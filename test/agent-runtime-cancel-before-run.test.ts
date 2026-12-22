import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate as tick } from "node:timers/promises";

import {
  blockingContext as harness,
  newConversationStore,
  removeHarnessUserData,
  runtimeWith as runtimeFor,
  type Runtime,
} from "./support/desktop-agent-runtime-harness.js";
import { smallWindow } from "./support/small-window-model.js";

// A Stop pressed while a run is still preparing (first-use context load, profile
// refresh, compaction, draft load) belongs to that run: the model must not start,
// no tool may run, and quiesce() must wait until the run has settled.
test.after(removeHarnessUserData);

const runtimeWith = (context: object, store: ReturnType<typeof newConversationStore>): Runtime =>
  runtimeFor(() => context, store);

for (const [blockedRefresh, phase] of [
  [1, "the first-use context load"],
  [2, "the profile refresh before compaction"],
  [3, "the setup inside executeAgentPrompt"],
] as const) {
  test(`a Stop during ${phase} stops the run before the model starts`, async () => {
    const { faux, context, entered, release } = harness(blockedRefresh);
    const store = newConversationStore();
    const { id } = await store.create();
    const runtime = runtimeWith(context, store);

    const running = runtime.prompt({ conversationId: id, text: "写一份简历" });
    await entered;
    runtime.cancel();
    release();
    const detail = await running;

    assert.equal(faux.state.callCount, 0, "the model ran although the user pressed Stop");
    assert.equal(detail.lastRun?.status, "cancelled");
    assert.equal((await store.get(id)).lastRun?.status, "cancelled");
    assert.equal(runtime.isRunning, false);
  });
}

test("a Stop during compaction aborts the summary request and the run", async () => {
  const { agent, faux, context } = harness(0);
  const summaryStarted = Promise.withResolvers<void>();
  let summarySignal: AbortSignal | undefined;
  let finishSummary = () => {};
  const assistant = (text: string, stopReason: string) => ({
    role: "assistant", content: [{ type: "text", text }], api: "faux", provider: "faux", model: "faux",
    usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
    stopReason, timestamp: Date.now(),
  });
  const models = {
    completeSimple: (_model: unknown, _context: unknown, options?: { signal?: AbortSignal }) => {
      summarySignal = options?.signal;
      summaryStarted.resolve();
      return new Promise((resolve) => {
        options?.signal?.addEventListener("abort", () => resolve(assistant("", "aborted")));
        finishSummary = () => resolve(assistant("SUMMARY", "stop"));
      });
    },
  };
  Object.assign(context, { compaction: { models, model: smallWindow(faux.getModel(), agent) } });
  const store = newConversationStore();
  const { id } = await store.create();
  await store.saveMessages(id, [
    { role: "user", content: [{ type: "text", text: "x".repeat(80_000) }], timestamp: 1 },
    assistant("earlier reply", "stop"),
  ] as never);
  const runtime = runtimeWith(context, store);

  const running = runtime.prompt({ conversationId: id, text: "继续" });
  await summaryStarted.promise;
  runtime.cancel();
  const signalAborted = summarySignal?.aborted === true;
  finishSummary();
  const detail = await running;

  assert.equal(signalAborted, true, "the compaction summary request did not receive the Stop signal");
  assert.equal(faux.state.callCount, 0);
  assert.equal(detail.lastRun?.status, "cancelled");
});

test("quiesce waits for a run that is still loading its context", async () => {
  const { faux, context, entered, release } = harness(1);
  const store = newConversationStore();
  const { id } = await store.create();
  const runtime = runtimeWith(context, store);
  const order: string[] = [];

  const running = runtime.prompt({ conversationId: id, text: "写一份简历" })
    .then(() => order.push("run settled"), () => order.push("run settled"));
  await entered;
  const quiescing = runtime.quiesce().then(() => order.push("quiesced"));
  await tick();
  await tick();
  assert.deepEqual(order, [], "quiesce resolved while a run was still preparing");
  release();
  await Promise.all([running, quiescing]);

  assert.deepEqual(order, ["run settled", "quiesced"]);
  assert.equal(faux.state.callCount, 0);
});
