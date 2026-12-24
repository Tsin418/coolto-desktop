import assert from "node:assert/strict";
import test from "node:test";

import type { AgentTool } from "@earendil-works/pi-agent-core";
import { fauxToolCall } from "@earendil-works/pi-ai/providers/faux";

import { ApprovalManager } from "../src/approvals/approval-manager.js";
import { ApprovalStore } from "../src/approvals/approval-store.js";
import { ActionExecutorRegistry } from "../src/approvals/executor-registry.js";
import { BROWSER_WRITE_ACCESS_ACTION_TYPE } from "../src/browser/write-access-approval.js";
import {
  attachFile, contextFor, ConversationSelectedFiles, conversationRuntime, fauxAgent,
  fauxAssistantMessage, newConversationStore, pause, removeConversationRunFiles, reply,
} from "./support/conversation-run-harness.js";

// Saving during a run protects against crashes. A full disk or a virus scanner
// holding the file must cost that protection only, never the answer or its speed.
test.after(removeConversationRunFiles);

const TURNS = 6;
let step = 0;
const noteTool = {
  name: "note", label: "note", description: "note", parameters: { type: "object", properties: {} },
  execute: async () => ({ content: [{ type: "text", text: `noted ${step += 1}` }], details: {} }),
} as unknown as AgentTool;
const toolTurns = (count: number) => Array.from({ length: count }, (_, index) =>
  reply([fauxToolCall("note", { index })], { stopReason: "toolUse" }));
const onDisk = async (id: string) => (await newConversationStore().get(id)).messages
  .map((message) => `${message.role}: ${message.content}`);
type Save = ReturnType<typeof newConversationStore>["saveMessages"];

/** Replaces the snapshots taken during a run; the final save carries an outcome. */
function interceptSnapshots(store: ReturnType<typeof newConversationStore>, snapshot: (save: () => ReturnType<Save>) => ReturnType<Save>) {
  const save = store.saveMessages.bind(store);
  store.saveMessages = ((...args: Parameters<Save>) =>
    args[5] ? save(...args) : snapshot(() => save(...args))) as Save;
}

test("a failing save before the run does not stop the run or lose the message", async () => {
  const { agent } = fauxAgent([reply("好的")]);
  const store = newConversationStore();
  const { id } = await store.create();
  const selectedFiles = new ConversationSelectedFiles();
  await attachFile(selectedFiles, id, "经历.md");
  store.saveSentMessage = async () => { throw new Error("EPERM: operation not permitted, rename"); };
  const detail = await conversationRuntime(() => contextFor(agent), store, { selectedFiles })
    .prompt({ conversationId: id, text: "整理这段经历" });
  assert.deepEqual(detail.messages.map((message) => message.content), ["整理这段经历", "好的"]);
  assert.deepEqual(detail.messages[0]?.attachments?.map((file) => file.filename), ["经历.md"]);
  assert.deepEqual(await onDisk(id), ["user: 整理这段经历", "assistant: 好的"]);
});

test("failing saves between turns do not fail the run", async () => {
  const { agent } = fauxAgent([...toolTurns(TURNS), reply("完成")], { tools: [noteTool] });
  const store = newConversationStore();
  const { id } = await store.create();
  let failed = 0;
  interceptSnapshots(store, async () => { failed += 1; throw new Error("ENOSPC: no space left on device"); });
  const detail = await conversationRuntime(() => contextFor(agent), store)
    .prompt({ conversationId: id, text: "开始" });
  assert.ok(failed > 0);
  assert.equal(detail.messages.at(-1)?.content, "完成");
  assert.equal(detail.lastRun?.status, "completed");
  assert.equal((await onDisk(id)).at(-1), "assistant: 完成");
});

test("slow saves between turns do not pile up in front of the answer", async () => {
  const { agent, faux } = fauxAgent([...toolTurns(TURNS), reply("完成")], { tools: [noteTool] });
  const store = newConversationStore();
  const { id } = await store.create();
  const locked = Promise.withResolvers<void>();
  let snapshots = 0;
  interceptSnapshots(store, async (save) => { snapshots += 1; await locked.promise; return save(); });
  const run = conversationRuntime(() => contextFor(agent), store).prompt({ conversationId: id, text: "开始" });
  // The model keeps working while the first save waits for the locked file.
  for (let waited = 0; faux.state.callCount <= TURNS && waited < 200; waited += 1) await pause(10);
  assert.equal(faux.state.callCount, TURNS + 1, "the run waited for the disk");
  await pause(50);
  locked.resolve();
  const detail = await run;
  assert.ok(snapshots <= 2, `${snapshots} saves ran before the answer could be saved`);
  assert.equal(detail.messages.at(-1)?.content, "完成");
});

test("quitting while the run is being prepared keeps the message", async () => {
  const entered = Promise.withResolvers<void>();
  const gate = Promise.withResolvers<void>();
  let refreshes = 0;
  const { agent } = fauxAgent([reply("好的")]);
  const store = newConversationStore();
  const { id } = await store.create();
  const runtime = conversationRuntime(() => contextFor(agent, {
    refreshProfilePreferenceContext: async () => {
      refreshes += 1;
      if (refreshes === 2) { entered.resolve(); await gate.promise; }
    },
  }), store);
  const run = runtime.prompt({ conversationId: id, text: "帮我写简历" });
  await entered.promise;
  await runtime.flushPending();
  assert.deepEqual(await onDisk(id), ["user: 帮我写简历"]);
  gate.resolve();
  await run;
});

test("quitting while an answer is written keeps what arrived and offers to continue", async () => {
  const text = Array.from({ length: 40 }, (_, index) => `第 ${index + 1} 点：编号 ${index * 37 + 11} 的要求你已经满足。`).join("");
  const { agent } = fauxAgent([reply(text)], {}, { tokensPerSecond: 200 });
  const store = newConversationStore();
  const { id } = await store.create();
  const runtime = conversationRuntime(() => contextFor(agent), store);
  const run = runtime.prompt({ conversationId: id, text: "这个岗位适合我吗" });
  for (let waited = 0; !agent.replySoFar && waited < 200; waited += 1) await pause(10);
  await pause(100);
  await runtime.flushPending();
  const saved = await newConversationStore().get(id);
  const partial = saved.messages.at(-1)!;
  assert.deepEqual(saved.messages.map(({ role }) => role), ["user", "assistant"]);
  assert.ok(partial.content.length > 0 && partial.content.length < text.length && text.startsWith(partial.content));
  assert.equal(saved.lastRun?.status, "failed");
  assert.equal(saved.lastRun?.canContinue, true);
  assert.match(saved.lastRun?.message ?? "", /上次的回答没有完成/u);
  // The quit was called off: the whole answer replaces the part, once.
  const detail = await run;
  assert.deepEqual(detail.messages.map(({ content }) => content), ["这个岗位适合我吗", text]);
  assert.equal(detail.lastRun?.status, "completed");
});

test("a run started by an approval is saved after every turn", async () => {
  const executors = new ActionExecutorRegistry();
  executors.register(BROWSER_WRITE_ACCESS_ACTION_TYPE, { execute: async () => assert.fail("not accepted") });
  const approvals = new ApprovalManager(new ApprovalStore(), executors);
  const entered = Promise.withResolvers<void>();
  const gate = Promise.withResolvers<void>();
  const { agent } = fauxAgent([
    ...toolTurns(1),
    async () => { entered.resolve(); await gate.promise; return fauxAssistantMessage("完成"); },
  ], { tools: [noteTool], approvalManager: approvals });
  const request = await approvals.request({
    actionType: BROWSER_WRITE_ACCESS_ACTION_TYPE, scopeKey: "browser", risk: "write",
    title: "允许写入页面", description: "填写投递表单", preview: { summary: [] },
  }, {});
  const store = newConversationStore();
  const { id } = await store.create();
  const run = conversationRuntime(() => contextFor(agent), store)
    .resolveApproval(id, request.id, { type: "custom", text: "先记录" });
  await entered.promise;
  const rolesOnDisk = async () => (await newConversationStore().loadMessages(id)).map((message) => message.role);
  // A busy machine needs more than a fixed pause; the answer stays held back all the while.
  for (let waited = 0; (await rolesOnDisk()).length < 3 && waited < 200; waited += 1) await pause(20);
  // The interim turn is part of what the model resumes from, not of the visible chat.
  assert.deepEqual(await rolesOnDisk(),
    ["user", "assistant", "toolResult"], "a crash here would lose the finished turn");
  gate.resolve();
  await run;
});
