import assert from "node:assert/strict";
import test from "node:test";

import { AgentHarnessServices } from "../src/agent-task/agent-harness-services.js";
import {
  AgentHarnessStateRepository,
  MemoryAgentHarnessStatePersistence,
} from "../src/agent-task/agent-harness-state-repository.js";
import { AgentTaskRunner } from "../src/agent-task/agent-task-runner.js";
import { TaskLifecycleController } from "../src/agent-task/task-lifecycle-controller.js";

const OWNER_ID = "owner-stale-stop";

// The inspector can show an old state: a stop or pause click on a task that already
// finished must not cut off the browser access or the run of whatever runs now.
async function finishedTask() {
  const services = new AgentHarnessServices(OWNER_ID, new AgentHarnessStateRepository(
    OWNER_ID, new MemoryAgentHarnessStatePersistence(),
  ));
  const task = await services.tasks.create("conversation-task", "Watch deadlines");
  const now = Date.now();
  await services.grants.create({
    ownerId: OWNER_ID, taskId: task.id, taskGoalHash: task.goalHash,
    allowedDomains: ["jobs.example"], blockedDomains: [],
    allowedActions: ["task.lifecycle", "browser.read"],
    jobCriteria: {}, assetPolicy: {}, answerPolicy: {}, submissionBudget: {},
    unattended: true, validFrom: new Date(now - 1_000).toISOString(),
    expiresAt: new Date(now + 86_400_000).toISOString(), policyVersion: "v1",
    confirmedByUserAt: new Date(now).toISOString(),
  });
  const runtime = { revoked: [] as string[], canceled: 0 };
  const runner = new AgentTaskRunner(services, {
    prompt: async () => {
      await new TaskLifecycleController(task.conversationId, services)
        .complete({ partial: false, summary: "done" });
    },
    cancel: () => { runtime.canceled += 1; },
    revokeBrowserAccess: (reason) => { runtime.revoked.push(reason); },
  });
  await runner.start(task.id);
  assert.equal((await services.tasks.get(task.id)).status, "completed");
  runtime.revoked.length = 0;
  return { runner, task, runtime };
}

test("a stale stop on a finished task leaves the current run's browser access", async () => {
  const { runner, task, runtime } = await finishedTask();
  assert.equal((await runner.cancel(task.id)).status, "completed");
  assert.deepEqual(runtime.revoked, []);
  assert.equal(runtime.canceled, 0);
});

test("a stale pause on a finished task is refused without touching the runtime", async () => {
  const { runner, task, runtime } = await finishedTask();
  await assert.rejects(runner.pause(task.id), /终态 AgentTask/);
  assert.deepEqual(runtime.revoked, []);
  assert.equal(runtime.canceled, 0);
});
