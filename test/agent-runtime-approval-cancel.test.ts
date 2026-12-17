import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate as tick } from "node:timers/promises";

import { ApprovalManager } from "../src/approvals/approval-manager.js";
import { ApprovalStore } from "../src/approvals/approval-store.js";
import { ActionExecutorRegistry } from "../src/approvals/executor-registry.js";
import type { ApprovalDecision } from "../src/approvals/types.js";
import { BROWSER_WRITE_ACCESS_ACTION_TYPE } from "../src/browser/write-access-approval.js";
import {
  blockingContext,
  newConversationStore,
  removeHarnessUserData,
  runtimeWith,
} from "./support/desktop-agent-runtime-harness.js";

// Resolving an approval can start model runs (a custom answer, the browser
// write-access / JD / resume continuations). A Stop that arrives while the
// resolution is still loading its context or queued behind the current run
// belongs to that resolution: the decision is recorded, no model run starts,
// and the run is reported as cancelled.
test.after(removeHarnessUserData);

async function approvalHarness(blockedRefresh: number) {
  let executed = false;
  const executors = new ActionExecutorRegistry();
  executors.register(BROWSER_WRITE_ACCESS_ACTION_TYPE, {
    execute: async () => {
      executed = true;
      return { summary: "已授予", details: { reason: "填写投递表单" } };
    },
  });
  const approvals = new ApprovalManager(new ApprovalStore(), executors);
  const harness = blockingContext(blockedRefresh, { approvalManager: approvals });
  const request = await approvals.request({
    actionType: BROWSER_WRITE_ACCESS_ACTION_TYPE, scopeKey: "browser", risk: "write",
    title: "允许写入页面", description: "填写投递表单", preview: { summary: [] },
  }, {});
  const store = newConversationStore();
  const { id } = await store.create();
  const runtime = runtimeWith(() => harness.context, store);
  return { ...harness, store, id, runtime, requestId: request.id, executed: () => executed };
}

test("control: an accepted write access continues with one model run", async () => {
  const { faux, id, runtime, requestId, executed } = await approvalHarness(0);
  const detail = await runtime.resolveApproval(id, requestId, { type: "accept" });
  assert.equal(executed(), true);
  assert.equal(faux.state.callCount, 1);
  assert.notEqual(detail.lastRun?.status, "cancelled");
});

for (const decision of [{ type: "accept" }, { type: "custom", text: "换一种方式填写" }] as ApprovalDecision[]) {
  test(`a Stop while a ${decision.type} resolution loads its context skips every model run`, async () => {
    const { faux, agent, id, runtime, requestId, executed, entered, release } = await approvalHarness(1);

    const resolving = runtime.resolveApproval(id, requestId, decision);
    await entered;
    runtime.cancel();
    release();
    const detail = await resolving;

    assert.equal(faux.state.callCount, 0, "a model run started after the user pressed Stop");
    assert.equal(detail.lastRun?.status, "cancelled");
    assert.equal(executed(), decision.type === "accept", "the user's decision itself is still applied");
    assert.deepEqual(agent.getPendingApprovals(), []);
    assert.equal(runtime.isRunning, false);
  });
}

test("a Stop while the resolution waits behind the current run skips the continuation", async () => {
  const { faux, store, id, runtime, requestId, executed, entered, release } = await approvalHarness(2);

  const prompting = runtime.prompt({ conversationId: id, text: "帮我填写这个投递表单" });
  await entered;
  const resolving = runtime.resolveApproval(id, requestId, { type: "accept" });
  await tick();
  await tick();
  runtime.cancel();
  release();
  await prompting;
  const detail = await resolving;

  assert.equal(faux.state.callCount, 0, "the write-access continuation ran after Stop");
  assert.equal(executed(), true);
  assert.equal(detail.lastRun?.status, "cancelled");
  assert.equal((await store.get(id)).lastRun?.status, "cancelled");
});

test("quiesce waits for an approval resolution that is still loading its context", async () => {
  const { faux, id, runtime, requestId, entered, release } = await approvalHarness(1);
  const order: string[] = [];

  const resolving = runtime.resolveApproval(id, requestId, { type: "accept" })
    .then(() => order.push("resolution settled"), () => order.push("resolution settled"));
  await entered;
  const quiescing = runtime.quiesce().then(() => order.push("quiesced"));
  await tick();
  await tick();
  assert.deepEqual(order, []);
  release();
  await Promise.all([resolving, quiescing]);

  assert.deepEqual(order, ["resolution settled", "quiesced"]);
  assert.equal(faux.state.callCount, 0);
});
