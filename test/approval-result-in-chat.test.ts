import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import type { ConversationDetail } from "../src/desktop/shared/types.js";
import {
  contextFor, conversationRuntime, fauxAgent, newConversationStore, removeConversationRunFiles, reply,
} from "./support/conversation-run-harness.js";
import { conversation, installChatApi, message, mountChatSession } from "./support/chat-session-harness.js";
import { loadComponent, mountSfc, registerSfc } from "./support/tracker-sfc.js";
import { hostTexts } from "./support/renderer-text.js";

// After "接受并执行" the card went away and the chat said nothing: not that the write was done,
// and a failure only until the next click.
test.after(removeConversationRunFiles);
registerSfc(["ApprovalResults"]);
const { fauxToolCall } = await import("@earendil-works/pi-ai/providers/faux");
const { AgentContextFactory } = await import("../src/desktop/main/agent-context-factory.js");
const { ApprovalManager } = await import("../src/approvals/approval-manager.js");
const { ApprovalStore } = await import("../src/approvals/approval-store.js");
const { ActionExecutorRegistry } = await import("../src/approvals/executor-registry.js");
const { UNFINISHED_RUN_TEXTS, withUnfinishedRun } = await import("../src/desktop/main/conversation-unfinished-run.js");
const renderer = (path: string) => import(new URL(`../src/desktop/renderer/src/${path}`, import.meta.url).href);
const { setLocale } = await renderer("i18n/locale.ts");
const { translateSentences } = await renderer("i18n/host-sentences.ts");
const { continueRequest } = await renderer("chat/continue-request.ts");

const ASKS = "请在卡片中确认。";

/** A chat whose agent shows one card of `actionType`; accepting it runs `execute`. */
async function chatWithCard(actionType: string, execute: () => Promise<{ summary: string }>) {
  const store = newConversationStore();
  const executors = new ActionExecutorRegistry();
  executors.register(actionType, { execute });
  const approvals = new ApprovalManager(new ApprovalStore(), executors);
  const { agent } = fauxAgent([
    reply(fauxToolCall("prepare", {}), { stopReason: "toolUse" }), reply(ASKS), reply("好的。"),
  ], { approvalManager: approvals, tools: [{
    name: "prepare", label: "p", description: "p", parameters: { type: "object", properties: {} },
    execute: async () => {
      await approvals.request({ actionType, scopeKey: "s", risk: "write", title: "记录这次投递？",
        description: "d", preview: { summary: [] } } as never, {});
      return { content: [{ type: "text", text: "ok" }], details: undefined };
    },
  }] as never });
  const runtime = conversationRuntime(() => ({}), store);
  AgentContextFactory.prototype.create = function (this: unknown, id: string) {
    const context = contextFor(agent, { matchReportStore: { listAll: () => [] } });
    (this as { dependencies: { events: { subscribe(id: string, context: object): void } } })
      .dependencies.events.subscribe(id, context);
    return context as never;
  };
  const { id } = await store.create();
  await runtime.prompt({ conversationId: id, text: "记一下" });
  const accept = () => runtime.resolveApproval(id, agent.getPendingApprovals()[0]!.id, { type: "accept" });
  return { id, store, runtime, agent, accept };
}
const below = (detail: ConversationDetail, anchor?: string) =>
  detail.messages.find((item) => item.id === anchor)?.content;

test("what an accepted card did stays under the message that showed it, also after a relaunch", async () => {
  const chat = await chatWithCard("tracker.application_record", async () => ({ summary: "已记录到「投递与面试」。" }));
  const answered = await chat.accept();
  await chat.runtime.prompt({ conversationId: chat.id, text: "谢谢" });
  for (const detail of [answered, await newConversationStore().get(chat.id)]) {
    const [result, ...more] = detail.approvalResults ?? [];
    assert.equal(more.length, 0);
    assert.deepEqual([result?.outcome, result?.text], ["done", "已记录到「投递与面试」。"]);
    assert.equal(below(detail, result?.anchorMessageId), ASKS);
  }
});

test("a failure or conflict is kept the same way, without a path of this computer", async () => {
  const chat = await chatWithCard("tracker.application_record", async () => {
    throw new Error("内容已变化，请重新检查 C:\\Users\\someone\\a.json");
  });
  await chat.accept();
  const [result] = (await newConversationStore().get(chat.id)).approvalResults ?? [];
  assert.deepEqual([result?.outcome, result?.title, result?.text],
    ["failed", "记录这次投递？", "内容已变化，请重新检查 a.json"]);
});

test("a declined card did nothing, and a saved job already has its own card", async () => {
  const declined = await chatWithCard("tracker.application_record", async () => ({ summary: "x" }));
  await declined.runtime.resolveApproval(declined.id, declined.agent.getPendingApprovals()[0]!.id, { type: "reject" });
  const saved = await chatWithCard("experience.import", async () => ({ summary: "已保存 1 条经历到本机" }));
  await saved.accept();
  for (const { store, id } of [declined, saved]) assert.deepEqual((await store.get(id)).approvalResults, []);
});

test("a crash right after the write does not claim that nothing was done", () => {
  const detail = { messages: [], approvalResults: [{ requestId: "a", title: "t", outcome: "done", text: "x",
    createdAt: "2026-12-22T10:00:05.000Z" }],
  lastRun: { status: "completed", awaitingApproval: true, message: null, artifactId: null, canContinue: false,
    updatedAt: "2026-12-22T10:00:00.000Z" } } as unknown as ConversationDetail;
  const relaunched = { busy: false, awaitingApproval: false };
  assert.equal(withUnfinishedRun(detail, relaunched).lastRun?.status, "completed");
  assert.equal(withUnfinishedRun({ ...detail, approvalResults: [] }, relaunched).lastRun?.status, "failed");
});

test("a crash while an accepted card is carried out says that it may already be done", async () => {
  let onDisk: ConversationDetail | undefined;
  const chat = await chatWithCard("tracker.application_record", async () => {
    onDisk = await newConversationStore().get((await newConversationStore().list())[0]!.id);
    return { summary: "已记录到「投递与面试」。" };
  });
  const relaunched = { busy: false, awaitingApproval: false };
  const waiting = await newConversationStore().get(chat.id);
  const lost = withUnfinishedRun(waiting, relaunched).lastRun;
  assert.equal(lost?.message, UNFINISHED_RUN_TEXTS.approvalLost);
  assert.doesNotMatch(continueRequest(lost), /已经接受/u);
  await chat.accept();
  assert.equal(onDisk?.id, chat.id);
  assert.equal(withUnfinishedRun(onDisk!, relaunched).lastRun?.message, UNFINISHED_RUN_TEXTS.approvalCutOff);
  assert.notEqual(UNFINISHED_RUN_TEXTS.approvalCutOff, undefined);
  // The model knows the card only as waiting: without this it offers the same step a second time.
  const request = continueRequest(withUnfinishedRun(onDisk!, relaunched).lastRun);
  assert.match(request, /上一张卡片我已经接受[\s\S]*请先查一下[\s\S]*不要再准备一次/u);
  setLocale("en-US");
  assert.match(translateSentences(request), /I accepted the last card.*check first whether that step was saved/u);
  setLocale("zh-CN");
});

test("the open chat shows the result at once, and a failed save does not leave its job card waiting", async () => {
  const { api, emit } = installChatApi();
  api.conversations.get = async (id: string) => conversation(id, [message("user", 1, "a"), message("assistant", 2, "b")]);
  const { chat, unmount } = await mountChatSession();
  await chat.selectConversation("A");
  emit("A", { type: "jd.proposal.created", data: { proposalId: "p", approvalRequestId: "r", title: "t", company: null,
    requirements: [], status: "pending", createdAt: new Date().toISOString() } });
  emit("A", { type: "approval.resolved", requestId: "r", decision: "accept" });
  emit("A", { type: "approval.failed", requestId: "r", message: "写入失败" });
  const data = { requestId: "r", title: "保存岗位描述", outcome: "failed", text: "写入失败", createdAt: new Date().toISOString() };
  emit("A", { type: "approval.result", data });
  emit("A", { type: "approval.result", data });
  assert.deepEqual(chat.current.value?.approvalResults?.map((item) => item.anchorMessageId), ["assistant-2"]);
  assert.equal(chat.runError.value, undefined, "said once, in the conversation");
  assert.deepEqual(chat.jdArtifacts.value, []);
  unmount();
});

test("the line is worded in the interface language and names the card only when it failed", async () => {
  const component = await loadComponent("ApprovalResults");
  const render = (result: object) => mountSfc(component, { results: [{ requestId: "r", title: "记录这次投递？",
    createdAt: "", ...result }] }).root.text.replace(/\s+/gu, " ").trim();
  const done = { outcome: "done", text: "已记录到「投递与面试」。" };
  const failed = { outcome: "failed", text: "确认内容已失效，请重新检查" };
  assert.equal(render(done), "已记录到「投递与面试」。");
  assert.match(render(failed), /^记录这次投递 · 没有完成 ?确认内容已失效，请重新检查$/u);
  setLocale("en-US");
  try {
    assert.equal(render(done), "Saved to Applications.");
    assert.doesNotMatch(render(failed), /\p{Script=Han}/u);
  } finally { setLocale("zh-CN"); }
});

const EXECUTORS = [
  "src/actions/experience-maintenance-executor.ts", "src/actions/preference-update-executor.ts",
  "src/actions/profile-update-executor.ts", "src/agent-task/answer-vault-approval-executor.ts",
  "src/agent-task/submission-approval-executor.ts",
  "src/browser/browser-write-access-executor.ts", "src/browser/resume-upload-executor.ts",
  "src/inbox-signals/inbox-action-approval-executor.ts", "src/resume/confirmation/augmented-executor.ts",
  "src/resume/export/export-executor.ts", "src/resume/material/experience-sync-executor.ts",
  "src/resume/save/save-executor.ts", "src/tracker/application-record-approval.ts",
];

test("every result a card can have reads as plain words, in both languages", () => {
  const summaries = EXECUTORS.flatMap(hostTexts).filter(({ owner }) => owner === "summary")
    .map(({ text }) => text.replaceAll("{}", "3"));
  assert.ok(summaries.length >= EXECUTORS.length, `the scanner found only ${summaries.length}`);
  for (const text of summaries) {
    assert.doesNotMatch(text, /同步|云|browser_|Tracker|InterviewRound|Answer Vault|幂等/u);
  }
  setLocale("en-US");
  try {
    assert.deepEqual(summaries.filter((text) => /\p{Script=Han}/u.test(translateSentences(text))), []);
  } finally { setLocale("zh-CN"); }
});

test("a notice saved from a chat offers the reply to it, under the same card", async () => {
  const value = await chatWithCard("mail.tracker_update", async () => ({
    summary: "「投递与面试」已更新。",
    details: { reply: { applicationId: "a-1", notice: "【星河科技】邀请您参加面试" } },
  }));
  const after = await value.accept();
  assert.deepEqual(after.approvalResults?.[0]?.reply, { applicationId: "a-1", notice: "【星河科技】邀请您参加面试" });
  assert.match(await readFile("src/desktop/renderer/src/components/ApprovalResults.vue", "utf8"), /<NoticeReplyButton[\s\S]*result\.reply\.notice/u);
});
