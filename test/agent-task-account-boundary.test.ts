import assert from "node:assert/strict";
import test from "node:test";

import { AgentHarnessServices } from "../src/agent-task/agent-harness-services.js";
import {
  AgentHarnessStateRepository,
  MemoryAgentHarnessStatePersistence,
} from "../src/agent-task/agent-harness-state-repository.js";
import { clearUserServices } from "../src/desktop/main/clear-user-services.js";
import type { UserServices } from "../src/desktop/main/user-services.js";

test("account change revokes gate, run and immutable grant", async () => {
  const ownerId = "owner";
  const harness = new AgentHarnessServices(
    ownerId,
    new AgentHarnessStateRepository(ownerId, new MemoryAgentHarnessStatePersistence()),
  );
  const task = await harness.tasks.create("conversation", "Monitor roles");
  const now = Date.now();
  await harness.grants.create({
    ownerId, taskId: task.id, taskGoalHash: task.goalHash,
    allowedDomains: ["jobs.example"], blockedDomains: [],
    allowedActions: ["browser.read", "task.lifecycle"],
    jobCriteria: {}, assetPolicy: {}, answerPolicy: {}, submissionBudget: {},
    unattended: true, validFrom: new Date(now - 1000).toISOString(),
    expiresAt: new Date(now + 60_000).toISOString(), policyVersion: "be2",
    confirmedByUserAt: new Date(now).toISOString(),
  });
  await harness.tasks.startRun({ taskId: task.id, wakeCause: "user" });
  const calls: string[] = [];
  const current = {
    agentHarness: harness,
    agent: { quiesce: async () => calls.push("cancel") },
    selectedFiles: { clear: () => calls.push("files") },
    deliveryResumeFiles: { clearStaging: async () => { calls.push("delivery-staging"); } },
    reminderScheduler: { quiesce: async () => calls.push("reminders") },
    agentTaskScheduler: {
      dispose: () => calls.push("task-scheduler-stop"),
      quiesce: async () => calls.push("task-scheduler-drain"),
    },
    agentTasks: { interrupt: () => calls.push("task-interrupt") },
  } as unknown as UserServices;
  await clearUserServices({
    current,
    reason: "account_changed",
    browser: { revokeWriteAccess: (reason: string) => calls.push(`gate:${reason}`) } as never,
    status: { clear: () => calls.push("status") } as never,
  });
  const active = await harness.grants.getActive(task.id);
  assert.equal(active.revocation?.reason, "account_changed");
  assert.equal((await harness.tasks.get(task.id)).status, "paused");
  // The live run is canceled before the scheduler tick that started it is awaited.
  assert.deepEqual(calls, [
    "gate:account_changed", "status", "task-scheduler-stop", "task-interrupt", "reminders",
    "cancel", "task-scheduler-drain", "files", "delivery-staging",
  ]);
});

test("a locked staging folder does not stop account-change cleanup", async () => {
  const ownerId = "owner";
  const harness = new AgentHarnessServices(
    ownerId,
    new AgentHarnessStateRepository(ownerId, new MemoryAgentHarnessStatePersistence()),
  );
  const task = await harness.tasks.create("conversation", "Monitor roles");
  const now = Date.now();
  await harness.grants.create({
    ownerId, taskId: task.id, taskGoalHash: task.goalHash,
    allowedDomains: ["jobs.example"], blockedDomains: [],
    allowedActions: ["browser.read", "task.lifecycle"],
    jobCriteria: {}, assetPolicy: {}, answerPolicy: {}, submissionBudget: {},
    unattended: true, validFrom: new Date(now - 1000).toISOString(),
    expiresAt: new Date(now + 60_000).toISOString(), policyVersion: "be2",
    confirmedByUserAt: new Date(now).toISOString(),
  });
  const calls: string[] = [];
  const current = {
    agentHarness: harness,
    agent: { quiesce: async () => undefined },
    selectedFiles: { clear: () => undefined },
    deliveryResumeFiles: { clearStaging: async () => { throw Object.assign(new Error("busy"), { code: "EBUSY" }); } },
    onboardingBrowser: { cleanup: async () => { calls.push("onboarding"); } },
    reminderScheduler: { quiesce: async () => undefined },
    agentTaskScheduler: { dispose: () => undefined, quiesce: async () => undefined },
    agentTasks: { interrupt: () => undefined },
  } as unknown as UserServices;
  await clearUserServices({
    current,
    reason: "account_changed",
    browser: { revokeWriteAccess: () => undefined } as never,
    status: { clear: () => undefined } as never,
  });
  assert.deepEqual(calls, ["onboarding"]);
  assert.equal((await harness.grants.getActive(task.id)).revocation?.reason, "account_changed");
});
