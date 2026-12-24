import assert from "node:assert/strict";
import test from "node:test";

import {
  contextFor, conversationRuntime, fauxAgent, newConversationStore, pause, removeConversationRunFiles, reply,
} from "./support/conversation-run-harness.js";

// One chat answers at a time. A message sent while another one did (an Agent task, or an accepted
// card) was refused with "请等待完成或先停止", without a way to stop it, and lost on the next click.
test.after(removeConversationRunFiles);
const { AgentRuntimeEvents } = await import("../src/desktop/main/agent-runtime-events.js");
const { knownTexts } = await import("../src/desktop/renderer/src/i18n/locale.js");

async function twoChats() {
  const store = newConversationStore();
  const entered = Promise.withResolvers<void>();
  const answer = Promise.withResolvers<void>();
  const first = fauxAgent([async () => { entered.resolve(); await answer.promise; return reply("第一个答完了")(); }]);
  const second = fauxAgent([reply("第二个的回答")]);
  const a = (await store.create()).id;
  const b = (await store.create()).id;
  const runtime = conversationRuntime((id) => contextFor(id === a ? first.agent : second.agent), store);
  const waiting: string[] = [];
  AgentRuntimeEvents.prototype.emitWaiting = (id: string) => { waiting.push(id); };
  const running = runtime.prompt({ conversationId: a, text: "第一个问题" });
  await entered.promise;
  // A busy machine needs more than a fixed pause before the message has joined the queue.
  const queuedUp = async () => {
    for (let tries = 0; !waiting.includes(b) && tries < 500; tries += 1) await pause(10);
    assert.deepEqual(waiting, [b]);
  };
  return { store, runtime, a, b, running, answer, waiting, queuedUp, second };
}

test("a message for another chat is saved, says that it waits, and is answered in turn", async () => {
  const { store, runtime, a, b, running, answer, queuedUp } = await twoChats();
  let done = false;
  const queued = runtime.promptInTurn({ conversationId: b, text: "第二个问题" }).then((detail) => { done = true; return detail; });
  await queuedUp();
  assert.equal(done, false);
  assert.deepEqual((await store.get(b)).messages.map(({ content }) => content), ["第二个问题"], "a crash does not lose it");
  await assert.rejects(runtime.promptInTurn({ conversationId: b, text: "noch einmal" }), /正在处理上一条消息/u);
  answer.resolve();
  assert.equal((await running).messages.at(-1)?.content, "第一个答完了");
  assert.deepEqual((await queued).messages.map(({ content }) => content), ["第二个问题", "第二个的回答"]);
  assert.equal(runtime.isRunning, false);
  assert.equal((await store.get(a)).messages.length, 2);
});

test("Stop ends the waiting only; the other chat goes on", async () => {
  const { runtime, b, running, answer, queuedUp, second } = await twoChats();
  const queued = runtime.promptInTurn({ conversationId: b, text: "第二个问题" });
  await queuedUp();
  runtime.stop();
  const detail = await queued;
  assert.deepEqual(detail.messages.map(({ content }) => content), ["第二个问题"]);
  assert.equal(detail.lastRun?.status, "cancelled");
  assert.equal(second.faux.state.callCount, 0);
  answer.resolve();
  assert.equal((await running).lastRun?.status, "completed");
  assert.equal(runtime.isRunning, false);
});

test("quitting ends what waits, and a background task is still told to come back later", async () => {
  const { runtime, b, running, answer, queuedUp } = await twoChats();
  await assert.rejects(runtime.prompt({ conversationId: b, text: "后台任务" }), /另一个对话正在回复/u);
  const queued = runtime.promptInTurn({ conversationId: b, text: "第二个问题" });
  await queuedUp();
  const quitting = runtime.quiesce();
  answer.resolve();
  await Promise.all([running, queued, quitting]);
  assert.equal(runtime.isRunning, false);
  assert.ok(knownTexts()["另一个对话正在回复，完成后会接着处理这里。不想等可以点停止。"]);
});

// Pausing the Agent task is the other way to get rid of the waiting. It took the message along.
test("stopping the task that runs lets the message that waits for it go on", async () => {
  const { runtime, b, running, answer, queuedUp } = await twoChats();
  const queued = runtime.promptInTurn({ conversationId: b, text: "第二个问题" });
  await queuedUp();
  runtime.cancelTaskRun();
  answer.resolve();
  assert.equal((await running).lastRun?.status, "cancelled");
  const detail = await queued;
  assert.equal(detail.lastRun?.status, "completed");
  assert.deepEqual(detail.messages.map(({ content }) => content), ["第二个问题", "第二个的回答"]);
  assert.equal(runtime.isRunning, false);
});

// The chat showed "AgentRunCancelledError: 任务已取消" to a user who had pressed Stop.
test("an accepted card whose waiting is stopped is not an error, and still waits for the user", async () => {
  const { runtime, b, running, answer, queuedUp, second } = await twoChats();
  let pending = 1;
  Object.assign(second.agent, { getPendingApprovals: () => Array.from({ length: pending }, () => ({ id: "card" })),
    resolveApproval: async () => { pending = 0; } });
  const accepted = runtime.resolveApproval(b, "card", { type: "accept" });
  await queuedUp();
  runtime.stop();
  assert.equal((await accepted).id, b);
  assert.equal(pending, 1);
  answer.resolve();
  assert.equal((await running).messages.at(-1)?.content, "第一个答完了");
  assert.equal(runtime.isRunning, false);
});
