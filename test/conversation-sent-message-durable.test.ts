import assert from "node:assert/strict";
import test from "node:test";

import { ApprovalManager } from "../src/approvals/approval-manager.js";
import { ApprovalStore } from "../src/approvals/approval-store.js";
import { ActionExecutorRegistry } from "../src/approvals/executor-registry.js";
import { BROWSER_WRITE_ACCESS_ACTION_TYPE } from "../src/browser/write-access-approval.js";
import {
  contextFor, conversationRuntime, fauxAgent, fauxAssistantMessage, newConversationStore,
  removeConversationRunFiles, reply,
} from "./support/conversation-run-harness.js";

// What the user typed is on disk before anything slow or fallible starts, and it
// stays there when the run is stopped or fails before the model saw it. A fresh
// store reads only the file, i.e. what a crash or a power cut would leave.
test.after(removeConversationRunFiles);

const onDisk = async (id: string) => (await newConversationStore().get(id)).messages
  .map((message) => `${message.role}: ${message.content}`);

test("a sent message is saved before the first model turn completes", async () => {
  const entered = Promise.withResolvers<void>();
  const gate = Promise.withResolvers<void>();
  const { agent } = fauxAgent([async () => {
    entered.resolve(); await gate.promise;
    return fauxAssistantMessage("好的");
  }]);
  const store = newConversationStore();
  const { id } = await store.create();
  const pasted = "这是我补充的项目经历：2022-03 至 2023-08 负责结算系统，日处理 120 万笔。";
  const run = conversationRuntime(() => contextFor(agent), store).prompt({ conversationId: id, text: pasted });
  await entered.promise;

  const saved = await newConversationStore().get(id);
  assert.deepEqual(saved.messages.map((message) => message.content), [pasted]);
  assert.notEqual(saved.title, "新对话");
  gate.resolve();
  const detail = await run;
  assert.deepEqual(detail.messages.map((message) => message.content), [pasted, "好的"]);
  assert.equal(detail.messages[0]?.id, saved.messages[0]?.id, "the message must keep its identity");
});

/** Stops or fails the run in the prompt setup, before the model is called. */
function interruptedSetup(fail: boolean) {
  const entered = Promise.withResolvers<void>();
  const gate = Promise.withResolvers<void>();
  const { faux, agent } = fauxAgent([reply("收到，继续。")]);
  let refreshes = 0;
  const context = contextFor(agent, {
    refreshProfilePreferenceContext: async () => {
      refreshes += 1;
      if (refreshes !== 2) return;
      entered.resolve(); await gate.promise;
      if (fail) throw new Error("资料读取失败");
    },
  });
  return { faux, context, entered: entered.promise, release: () => gate.resolve() };
}

test("Stop before the model starts keeps the message, also for the next turn", async () => {
  const { faux, context, entered, release } = interruptedSetup(false);
  const store = newConversationStore();
  const { id } = await store.create();
  const runtime = conversationRuntime(() => context, store);
  const run = runtime.prompt({ conversationId: id, text: "帮我写一份后端简历" });
  await entered;
  runtime.cancel();
  release();
  const detail = await run;

  assert.equal(faux.state.callCount, 0);
  assert.equal(detail.lastRun?.status, "cancelled");
  assert.deepEqual(detail.messages.map((message) => message.content), ["帮我写一份后端简历"]);
  assert.deepEqual(await onDisk(id), ["user: 帮我写一份后端简历"]);

  await runtime.prompt({ conversationId: id, text: "继续" });
  assert.deepEqual(await onDisk(id),
    ["user: 帮我写一份后端简历", "user: 继续", "assistant: 收到，继续。"]);
});

test("a run that fails before the model starts keeps the message", async () => {
  const { context, entered, release } = interruptedSetup(true);
  const store = newConversationStore();
  const { id } = await store.create();
  const run = conversationRuntime(() => context, store)
    .prompt({ conversationId: id, text: "帮我写一份后端简历" });
  await entered;
  release();
  await assert.rejects(run, /资料读取失败/u);
  assert.deepEqual(await onDisk(id), ["user: 帮我写一份后端简历"]);
  assert.equal((await store.get(id)).lastRun?.status, "failed");
});

async function pendingApproval(responses: Parameters<typeof fauxAgent>[0]) {
  const executors = new ActionExecutorRegistry();
  executors.register(BROWSER_WRITE_ACCESS_ACTION_TYPE, {
    execute: async () => assert.fail("a custom answer must not execute the action"),
  });
  const approvals = new ApprovalManager(new ApprovalStore(), executors);
  const { faux, agent } = fauxAgent(responses, { approvalManager: approvals });
  const request = await approvals.request({
    actionType: BROWSER_WRITE_ACCESS_ACTION_TYPE, scopeKey: "browser", risk: "write",
    title: "允许写入页面", description: "填写投递表单", preview: { summary: [] },
  }, {});
  const store = newConversationStore();
  const { id } = await store.create();
  return { faux, agent, store, id, requestId: request.id };
}

test("a custom approval answer is saved before the model turn completes", async () => {
  const entered = Promise.withResolvers<void>();
  const gate = Promise.withResolvers<void>();
  const { agent, store, id, requestId } = await pendingApproval([async () => {
    entered.resolve(); await gate.promise;
    return fauxAssistantMessage("好的");
  }]);
  const run = conversationRuntime(() => contextFor(agent), store)
    .resolveApproval(id, requestId, { type: "custom", text: "先别填写，我补充一段经历" });
  await entered.promise;
  assert.deepEqual(await onDisk(id), ["user: 先别填写，我补充一段经历"]);
  gate.resolve();
  await run;
  assert.deepEqual(await onDisk(id), ["user: 先别填写，我补充一段经历", "assistant: 好的"]);
});

test("a custom approval answer survives a Stop before the model starts", async () => {
  const { faux, agent, store, id, requestId } = await pendingApproval([reply("好的")]);
  const entered = Promise.withResolvers<void>();
  const gate = Promise.withResolvers<void>();
  const runtime = conversationRuntime(() => contextFor(agent, {
    refreshProfilePreferenceContext: async () => { entered.resolve(); await gate.promise; },
  }), store);
  const run = runtime.resolveApproval(id, requestId, { type: "custom", text: "换一种方式填写" });
  await entered.promise;
  runtime.cancel();
  gate.resolve();
  const detail = await run;
  assert.equal(faux.state.callCount, 0);
  assert.equal(detail.lastRun?.status, "cancelled");
  assert.deepEqual(await onDisk(id), ["user: 换一种方式填写"]);
});

test("sending a new message clears the previous run's outcome", async () => {
  const entered = Promise.withResolvers<void>();
  const gate = Promise.withResolvers<void>();
  const { agent } = fauxAgent([
    reply("", { stopReason: "error", errorMessage: "401 invalid api key" }),
    async () => { entered.resolve(); await gate.promise; return fauxAssistantMessage("好的"); },
  ]);
  const store = newConversationStore();
  const { id } = await store.create();
  const runtime = conversationRuntime(() => contextFor(agent), store);
  await assert.rejects(runtime.prompt({ conversationId: id, text: "第一条" }));
  assert.equal((await store.get(id)).lastRun?.status, "failed");
  const run = runtime.prompt({ conversationId: id, text: "第二条" });
  await entered.promise;
  // After a crash here, "任务未完成" would describe the wrong message.
  assert.equal((await newConversationStore().get(id)).lastRun, undefined);
  gate.resolve();
  assert.equal((await run).lastRun?.status, "completed");
});
