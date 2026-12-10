import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

import { AgentHarnessServices } from "../src/agent-task/agent-harness-services.js";
import {
  AgentHarnessStateRepository,
  MemoryAgentHarnessStatePersistence,
} from "../src/agent-task/agent-harness-state-repository.js";
import { AgentTaskRunner } from "../src/agent-task/agent-task-runner.js";

const ownerId = "owner-crash-receipt";
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const idleRuntime = {
  prompt: async () => undefined, cancel: () => undefined,
  revokeBrowserAccess: () => undefined,
};

function open(persistence: MemoryAgentHarnessStatePersistence) {
  return new AgentHarnessServices(
    ownerId, new AgentHarnessStateRepository(ownerId, persistence),
  );
}

/** Mirrors ApplicationSubmissionService.#authorize: a 2-minute browser_submit token. */
async function startSubmit(t: TestContext) {
  t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 11, 10, 9) });
  const persistence = new MemoryAgentHarnessStatePersistence();
  const repository = new AgentHarnessStateRepository(ownerId, persistence);
  const services = new AgentHarnessServices(ownerId, repository);
  const task = await services.tasks.create("conversation-crash", "Apply to jobs");
  const now = Date.now();
  const grant = await services.grants.create({
    ownerId, taskId: task.id, taskGoalHash: task.goalHash,
    allowedDomains: ["jobs.example"], blockedDomains: [],
    allowedActions: ["task.lifecycle", "browser.read", "browser.submit"],
    jobCriteria: { loopKind: "resume_job_apply" }, assetPolicy: {}, answerPolicy: {},
    submissionBudget: {}, unattended: true,
    validFrom: new Date(now - 1_000).toISOString(),
    expiresAt: new Date(now + 400 * DAY).toISOString(), policyVersion: "v1",
    confirmedByUserAt: new Date(now).toISOString(),
  });
  const run = await services.tasks.startRun({ taskId: task.id, wakeCause: "user" });
  const token = await services.ledger.issue({
    ownerId, taskId: task.id, runId: run.id, toolName: "browser_submit",
    requestHash: "submit-request", grantHash: grant.contentHash,
    targetOrigin: "https://jobs.example", tabId: "tab-1", observationHash: null,
    expiresAt: new Date(now + 2 * MINUTE).toISOString(),
  });
  return { persistence, repository, services, task, run, token };
}

/** Mirrors ApplicationSubmissionService.#finalize after the click. */
function finalize(services: AgentHarnessServices, tokenId: string) {
  return services.ledger.consume({
    tokenId, toolCallId: "submission:intent-1",
    targetOrigin: "https://jobs.example", tabId: "tab-1", observationHash: null,
    status: "succeeded", observationAfterHash: null,
  });
}

for (const [label, gap] of [
  ["30 seconds", 30_000], ["3 minutes", 3 * MINUTE], ["30 days", 30 * DAY],
] as const) {
  test(`a submit interrupted by a crash gets an uncertain receipt after reopening ${label} later`,
    async (t) => {
      const { persistence, task, run, token } = await startSubmit(t);
      // The process dies mid-click; the user reopens the app later.
      t.mock.timers.tick(gap);
      const restarted = open(persistence);
      await new AgentTaskRunner(restarted, idleRuntime).recoverInterrupted();

      const receipts = await restarted.ledger.listReceipts(task.id);
      assert.equal(receipts.length, 1);
      assert.equal(receipts[0]!.status, "uncertain");
      assert.equal(receipts[0]!.errorCode, "run_interrupted_before_receipt");
      assert.equal(receipts[0]!.runId, run.id);
      assert.equal(receipts[0]!.toolName, "browser_submit");
      assert.equal((await restarted.tasks.get(task.id)).status, "paused");

      // A retried #finalize resolves to the same uncertain receipt instead of
      // throwing forever, and can never upgrade it to a succeeded submit.
      const retried = await finalize(restarted, token.id);
      assert.equal(retried.id, receipts[0]!.id);
      assert.equal(retried.status, "uncertain");
      assert.equal((await restarted.ledger.listReceipts(task.id)).length, 1);
    });
}

test("an expired submit token kept as evidence still cannot authorize the action", async (t) => {
  const { services, task, token } = await startSubmit(t);
  t.mock.timers.tick(3 * MINUTE);
  // Any unrelated write runs retention over the whole harness state.
  await services.tasks.create("conversation-other", "Unrelated write");
  assert.equal(
    (await services.ledger.listReceipts(task.id)).length, 0,
    "keeping the token must not invent a receipt while the run is still live",
  );
  const late = await finalize(services, token.id);
  assert.equal(late.status, "blocked");
  assert.equal(late.errorCode, "action_token_context_mismatch_or_expired");
  assert.equal((await finalize(services, token.id)).id, late.id);
  assert.deepEqual(
    (await services.ledger.listReceipts(task.id)).map((receipt) => receipt.status),
    ["blocked"],
  );
});

test("an expired unused token is pruned once its run can no longer be reconciled",
  async (t) => {
    const { repository, services, task, token } = await startSubmit(t);
    t.mock.timers.tick(3 * MINUTE);
    // Run ended without ledger reconciliation, then the task moved on to a new run.
    await services.tasks.setHostStatus(task.id, "paused");
    await services.tasks.startRun({ taskId: task.id, wakeCause: "user" });
    const tokens = await repository.read((state) => state.actionTokens.map((value) => value.id));
    assert.equal(tokens.includes(token.id), false);
    await assert.rejects(finalize(services, token.id), /ActionToken 不存在/u);
  });
