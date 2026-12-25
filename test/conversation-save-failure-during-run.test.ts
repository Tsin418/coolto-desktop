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
  fauxAssistantMessage, newConversationStore, removeConversationRunFiles, reply,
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

// The limit is only there to end a run that hangs; nothing waits for it.
test("slow saves between turns do not pile up in front of the answer", { timeout: 60_000 }, async () => {
  const { agent, faux } = fauxAgent([...toolTurns(TURNS), reply("完成")], { tools: [noteTool] });
  const answered = Promise.withResolvers<void>();
  let turns = 0;
  agent.subscribe((event) => {
    if (event.type === "turn.completed" && (turns += 1) > TURNS) setImmediate(answered.resolve);
  });
  const store = newConversationStore();
  const { id } = await store.create();
  const locked = Promise.withResolvers<void>();
  let snapshots = 0;
  interceptSnapshots(store, async (save) => { snapshots += 1; await locked.promise; return save(); });
  const run = conversationRuntime(() => contextFor(agent), store).prompt({ conversationId: id, text: "开始" });
  // The last turn ends while the first save still waits for the locked file.
  // A run that waited for the disk never gets there.
  await answered.promise;
  assert.equal(faux.state.callCount, TURNS + 1);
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
  // The answer's own save waits, so a slow disk cannot put it over the part saved while quitting.
  const quitChecked = Promise.withResolvers<void>();
  const save = store.saveMessages.bind(store);
  store.saveMessages = async (...args: Parameters<Save>) => {
    if (args[5]?.status === "completed") await quitChecked.promise;
    return save(...args);
  };
  const writing = Promise.withResolvers<void>();
  agent.subscribe((event) => { if (event.type === "message.delta") writing.resolve(); });
  const runtime = conversationRuntime(() => contextFor(agent), store);
  const run = runtime.prompt({ conversationId: id, text: "这个岗位适合我吗" });
  await writing.promise;
  await runtime.flushPending();
  const saved = await newConversationStore().get(id);
  const partial = saved.messages.at(-1)!;
  assert.deepEqual(saved.messages.map(({ role }) => role), ["user", "assistant"]);
  assert.ok(partial.content.length > 0 && partial.content.length < text.length && text.startsWith(partial.content));
  assert.equal(saved.lastRun?.status, "failed");
  assert.equal(saved.lastRun?.canContinue, true);
  assert.match(saved.lastRun?.message ?? "", /上次的回答没有完成/u);
  // The quit was called off: the whole answer replaces the part, once.
  quitChecked.resolve();
  const detail = await run;
  assert.deepEqual(detail.messages.map(({ content }) => content), ["这个岗位适合我吗", text]);
  assert.equal(detail.lastRun?.status, "completed");
});

test("quitting while the finished answer is saved does not call it unfinished", async () => {
  const { agent } = fauxAgent([reply("好的")]);
  const store = newConversationStore();
  const { id } = await store.create();
  const saving = Promise.withResolvers<void>();
  const disk = Promise.withResolvers<void>();
  const save = store.saveMessages.bind(store);
  store.saveMessages = async (...args: Parameters<Save>) => {
    if (args[5]?.status === "completed") { saving.resolve(); await disk.promise; }
    return save(...args);
  };
  const runtime = conversationRuntime(() => contextFor(agent), store);
  const run = runtime.prompt({ conversationId: id, text: "这个岗位适合我吗" });
  await saving.promise;
  const quitting = runtime.flushPending();
  disk.resolve();
  await Promise.all([quitting, run]);
  const saved = await newConversationStore().get(id);
  assert.deepEqual(saved.messages.map(({ content }) => content), ["这个岗位适合我吗", "好的"]);
  assert.equal(saved.lastRun?.status, "completed");
});

test("quitting during the second answer keeps that part, also after a first one that was saved whole", async () => {
  const entered = Promise.withResolvers<void>();
  const gate = Promise.withResolvers<void>();
  const { agent } = fauxAgent([reply("好的"),
    async () => { entered.resolve(); await gate.promise; return fauxAssistantMessage("再说一遍"); }]);
  const store = newConversationStore();
  const { id } = await store.create();
  const context = contextFor(agent);
  const runtime = conversationRuntime(() => context, store);
  await runtime.prompt({ conversationId: id, text: "这个岗位适合我吗" });
  const run = runtime.prompt({ conversationId: id, text: "为什么" });
  await entered.promise;
  await runtime.flushPending();
  assert.equal((await newConversationStore().get(id)).lastRun?.status, "failed");
  gate.resolve();
  await run;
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
  const turnSaved = Promise.withResolvers<void>();
  let snapshots = 0;
  interceptSnapshots(store, (save) => {
    snapshots += 1;
    const saving = save();
    void saving.then(() => turnSaved.resolve(), turnSaved.reject);
    return saving;
  });
  const run = conversationRuntime(() => contextFor(agent), store)
    .resolveApproval(id, request.id, { type: "custom", text: "先记录" });
  await entered.promise;
  await new Promise((resolve) => setImmediate(resolve));
  assert.ok(snapshots > 0, "the model is asked again and the finished turn was not saved");
  // The answer stays held back, so only the save after the finished turn can be on disk.
  await turnSaved.promise;
  const roles = (await newConversationStore().loadMessages(id)).map((message) => message.role);
  // The interim turn is part of what the model resumes from, not of the visible chat.
  assert.deepEqual(roles, ["user", "assistant", "toolResult"], "a crash here would lose the finished turn");
  gate.resolve();
  await run;
});
