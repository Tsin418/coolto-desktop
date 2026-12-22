import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

import type { ConversationDetail, JdArtifactData } from "../src/desktop/shared/types.js";
import {
  contextFor, conversationRuntime, fauxAgent, newConversationStore, removeConversationRunFiles, reply,
} from "./support/conversation-run-harness.js";
import { setLocale, translate } from "../src/desktop/renderer/src/i18n/locale.js";

// A relaunch forgot the card of a saved job, said nothing about an answer it cut off, and
// left "请在卡片中确认" standing without a card.
test.after(removeConversationRunFiles);
const { fauxToolCall } = await import("@earendil-works/pi-ai/providers/faux");
const { AgentContextFactory } = await import("../src/desktop/main/agent-context-factory.js");
const { ApprovalManager } = await import("../src/approvals/approval-manager.js");
const { ApprovalStore } = await import("../src/approvals/approval-store.js");
const { ActionExecutorRegistry } = await import("../src/approvals/executor-registry.js");
const { JdProposalStore } = await import("../src/jd/proposal-store.js");
const { registerConversationAgentIpc } = await import("../src/desktop/main/conversation-agent-ipc.js");
const { UNFINISHED_RUN_TEXTS } = await import("../src/desktop/main/conversation-unfinished-run.js");
const shared = new URL("../src/desktop/shared/", import.meta.url);
registerHooks({
  resolve: (specifier, context, next) => next(specifier.startsWith("@desktop/")
    ? new URL(`${specifier.slice("@desktop/".length)}.ts`, shared).href : specifier, context),
});
const { useJdArtifacts } = await import(
  new URL("../src/desktop/renderer/src/chat/use-jd-artifacts.ts", import.meta.url).href);

const JD = { title: "后端开发工程师", company: "星河科技",
  requirements: [{ text: "熟悉 Go", category: "skill", importance: "high", keywords: [] }] };

/** One app process on the same files: store, runtime, IPC and an agent that can prepare a job. */
function launch(responses: Parameters<typeof fauxAgent>[0], tasks: object[] | Error = []) {
  const store = newConversationStore();
  const executors = new ActionExecutorRegistry();
  const jdProposalStore = new JdProposalStore();
  const decided = () => { jdProposalStore.clear(jdProposalStore.getActive()!.id); };
  executors.register("jd.save", {
    execute: async () => { decided(); return { summary: "已保存", details: { jdId: "jd-1", title: JD.title } }; },
    reject: decided });
  executors.register("other", { execute: async () => ({ summary: "完成" }) });
  const approvals = new ApprovalManager(new ApprovalStore(), executors);
  const { agent } = fauxAgent(responses, { approvalManager: approvals, tools: [{
    name: "prepare_jd_import", label: "jd", description: "jd", parameters: { type: "object", properties: {} },
    execute: async () => {
      jdProposalStore.create("岗位职责", JD.title, JD.company, null, JD.requirements as never);
      await approvals.request({ actionType: "jd.save", scopeKey: "jd", risk: "medium", title: "保存岗位描述",
        description: "保存", preview: { summary: [] } } as never, {});
      return { content: [{ type: "text", text: "ok" }], details: undefined };
    },
  }, {
    name: "prepare_other", label: "other", description: "other", parameters: { type: "object", properties: {} },
    execute: async () => {
      await approvals.request({ actionType: "other", scopeKey: "other", risk: "medium", title: "更新画像",
        description: "更新", preview: { summary: [] } } as never, {});
      return { content: [{ type: "text", text: "ok" }], details: undefined };
    },
  }] as never });
  const runtime = conversationRuntime(() => ({}), store);
  AgentContextFactory.prototype.create = function (this: unknown, id: string) {
    const context = contextFor(agent, { jdProposalStore, approvalManager: approvals, matchReportStore: { listAll: () => [] } });
    (this as { dependencies: { events: { subscribe(id: string, context: object): void } } })
      .dependencies.events.subscribe(id, context);
    return context as never;
  };
  const handlers = new Map<string, (...args: unknown[]) => Promise<unknown>>();
  registerConversationAgentIpc(
    { handle: (channel: string, handler: never) => handlers.set(channel, handler) } as never,
    {} as never, async () => ({
      conversations: store, agent: runtime, agentHarness: { tasks: { list: async () => { if (tasks instanceof Error) throw tasks; return tasks; } } },
    }) as never, {} as never,
  );
  const open = (id: string) => handlers.get("conversations:get")!({}, id) as Promise<ConversationDetail>;
  return { store, runtime, agent, open };
}
const prepareJd = () => reply(fauxToolCall("prepare_jd_import", {}), { stopReason: "toolUse" });

test("the card of a saved job is back under its reply after a relaunch", async () => {
  const first = launch([prepareJd(), reply("请在卡片中确认保存。"), reply("岗位已保存。")]);
  const { id } = await first.store.create();
  await first.runtime.prompt({ conversationId: id, text: "保存这个岗位" });
  assert.deepEqual((await first.open(id)).jdArtifacts, [], "a card that still waits is not stored as saved");
  const [approval] = first.agent.getPendingApprovals();
  await first.runtime.resolveApproval(id, approval!.id, { type: "accept" });

  const detail = await launch([]).open(id);
  assert.equal(detail.jdArtifacts?.length, 1);
  const view = useJdArtifacts();
  view.switchConversation(id, detail.jdArtifacts);
  const [card] = view.jdArtifacts.value as JdArtifactData[];
  assert.deepEqual([card!.title, card!.company, card!.status, card!.jdId, card!.requirements.length],
    [JD.title, JD.company, "saved", "jd-1", 1]);
  assert.equal(detail.messages.find(({ id: messageId }) => messageId === card!.anchorMessageId)?.content,
    "请在卡片中确认保存。");
  assert.equal(detail.lastRun?.status, "completed");
});

test("a card that waited for the user is announced as expired after a relaunch, not before", async () => {
  // The card of a job comes back instead: see several-jobs-wait-in-line.test.ts.
  const first = launch([reply(fauxToolCall("prepare_other", {}), { stopReason: "toolUse" }), reply("请在卡片中确认。")]);
  const { id } = await first.store.create();
  await first.runtime.prompt({ conversationId: id, text: "更新我的画像" });
  assert.equal((await first.open(id)).lastRun?.status, "completed", "the card is on screen");

  const { lastRun } = await launch([]).open(id);
  assert.deepEqual([lastRun?.status, lastRun?.message, lastRun?.canContinue],
    ["failed", UNFINISHED_RUN_TEXTS.approvalLost, true]);
});

test("the card of a task comes back by itself: the chat does not offer to prepare it", async () => {
  const first = launch([reply(fauxToolCall("prepare_other", {}), { stopReason: "toolUse" }), reply("等待确认。")]);
  const { id } = await first.store.create();
  await first.runtime.prompt({ conversationId: id, text: "检查邮件" });
  const task = (reason: string) => ({ conversationId: id, status: "waiting", waiting: { reason } });
  assert.equal((await launch([], [task("timer")]).open(id)).lastRun?.status, "completed");
  // Without a valid grant the task stays where it was: then the chat still says it.
  assert.equal((await launch([], [task("approval")]).open(id)).lastRun?.message, UNFINISHED_RUN_TEXTS.approvalLost);
  assert.equal((await launch([], new Error("tasks unreadable")).open(id)).messages.length, 2, "the chat opens all the same");
});

test("a declined card is over: nothing is announced", async () => {
  const first = launch([prepareJd(), reply("请在卡片中确认保存。")]);
  const { id } = await first.store.create();
  await first.runtime.prompt({ conversationId: id, text: "保存这个岗位" });
  await first.runtime.resolveApproval(id, first.agent.getPendingApprovals()[0]!.id, { type: "reject" });
  assert.equal((await launch([]).open(id)).lastRun?.status, "completed");
});

test("an answer cut off by a crash offers to continue; one still running does not", async () => {
  const entered = Promise.withResolvers<void>();
  const gate = Promise.withResolvers<void>();
  const first = launch([async () => { entered.resolve(); await gate.promise; return reply("完成")(); }]);
  const { id } = await first.store.create();
  assert.equal((await first.open(id)).lastRun, undefined, "an empty conversation has nothing to finish");
  const run = first.runtime.prompt({ conversationId: id, text: "写一份很长的分析" });
  await entered.promise;
  assert.equal((await first.open(id)).lastRun, undefined);
  // The process dies here: a new one only has the files.
  const { lastRun } = await launch([]).open(id);
  assert.deepEqual([lastRun?.status, lastRun?.message, lastRun?.canContinue],
    ["failed", UNFINISHED_RUN_TEXTS.interrupted, true]);
  gate.resolve();
  await run;
  assert.equal((await launch([]).open(id)).lastRun?.status, "completed");
});

test("asking again after a failure sends the same message once", async () => {
  const failed = async () => ({ ...await reply("")(), stopReason: "error" as const, errorMessage: "模型服务暂时出错，请稍后再试。" });
  const { store, runtime, agent } = launch([failed, reply("你好！")]);
  const { id } = await store.create();
  await assert.rejects(runtime.prompt({ conversationId: id, text: "你好" }));
  const detail = await runtime.prompt({ conversationId: id, text: "你好", retry: true });
  assert.deepEqual(detail.messages.map(({ role, content }) => [role, content]), [["user", "你好"], ["assistant", "你好！"]]);
  assert.equal(agent.getMessages().length, 2);
  assert.equal(detail.lastRun?.status, "completed");
});

test("the notices exist in English", () => {
  setLocale("en-US");
  try {
    for (const text of Object.values(UNFINISHED_RUN_TEXTS)) assert.doesNotMatch(translate(text), /[一-鿿]/u);
  } finally { setLocale("zh-CN"); }
});
