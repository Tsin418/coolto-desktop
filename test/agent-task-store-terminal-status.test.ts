import assert from "node:assert/strict";
import test from "node:test";

import { AgentHarnessServices } from "../src/agent-task/agent-harness-services.js";
import { AgentTaskRunner } from "../src/agent-task/agent-task-runner.js";
import {
  AgentHarnessStateRepository,
  MemoryAgentHarnessStatePersistence,
} from "../src/agent-task/agent-harness-state-repository.js";
import type { AgentTaskStatus, AgentTaskV1 } from "../src/agent-task/task-types.js";

const OWNER_ID = "owner-terminal";
const TERMINAL_ERROR = /终态 AgentTask 不能重新运行/u;
type HostStatus = "paused" | "canceled" | "expired" | "failed";
// Lets the clock move so an unwanted rewrite of updatedAt/terminalAt is visible.
const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

async function setup() {
  const services = new AgentHarnessServices(OWNER_ID, new AgentHarnessStateRepository(
    OWNER_ID, new MemoryAgentHarnessStatePersistence(),
  ));
  const task = await services.tasks.create("conversation-terminal", "Apply to jobs");
  const now = Date.now();
  await services.grants.create({
    ownerId: OWNER_ID, taskId: task.id, taskGoalHash: task.goalHash,
    allowedDomains: ["jobs.example"], blockedDomains: [],
    allowedActions: ["task.lifecycle"], jobCriteria: {}, assetPolicy: {},
    answerPolicy: {}, submissionBudget: {}, unattended: true,
    validFrom: new Date(now - 1_000).toISOString(),
    expiresAt: new Date(now + 86_400_000).toISOString(), policyVersion: "terminal",
    confirmedByUserAt: new Date(now).toISOString(),
  });
  let prompts = 0;
  const runner = new AgentTaskRunner(services, {
    prompt: async () => {
      prompts += 1;
      const run = await services.tasks.getActiveRun(task.id);
      await services.tasks.finishRun({
        taskId: task.id, runId: run.id, taskStatus: "completed", stopReason: "done",
      });
    },
    cancel: () => undefined,
    revokeBrowserAccess: () => undefined,
  });
  return { services, runner, taskId: task.id, prompts: () => prompts };
}

async function finished(
  value: Awaited<ReturnType<typeof setup>>,
  status: "completed" | "partially_completed",
): Promise<AgentTaskV1> {
  const run = await value.services.tasks.startRun({ taskId: value.taskId, wakeCause: "user" });
  return value.services.tasks.finishRun({
    taskId: value.taskId, runId: run.id, taskStatus: status, stopReason: "done",
  });
}

async function terminal(
  value: Awaited<ReturnType<typeof setup>>,
  status: AgentTaskStatus,
): Promise<AgentTaskV1> {
  if (status === "completed" || status === "partially_completed") {
    return finished(value, status);
  }
  await value.services.tasks.startRun({ taskId: value.taskId, wakeCause: "user" });
  return value.services.tasks.setHostStatus(value.taskId, status as HostStatus);
}

test("a stale pause on a completed task is refused and resume never runs it again", async () => {
  const value = await setup();
  const completed = await finished(value, "completed");
  await tick();

  await assert.rejects(value.runner.pause(value.taskId), TERMINAL_ERROR);
  const afterPause = await value.services.tasks.get(value.taskId);
  assert.equal(afterPause.status, "completed");
  assert.equal(afterPause.terminalAt, completed.terminalAt);
  assert.equal(afterPause.updatedAt, completed.updatedAt);

  await assert.rejects(value.runner.resume(value.taskId), TERMINAL_ERROR);
  assert.equal(value.prompts(), 0);
  assert.equal((await value.services.tasks.get(value.taskId)).status, "completed");
});

test("a stale cancel on a completed task keeps the completed fact", async () => {
  const value = await setup();
  const completed = await finished(value, "completed");
  await tick();

  const next = await value.runner.cancel(value.taskId);
  assert.equal(next.status, "completed");
  assert.equal(next.terminalAt, completed.terminalAt);
  assert.equal(next.updatedAt, completed.updatedAt);
  await assert.rejects(value.runner.resume(value.taskId), TERMINAL_ERROR);
  assert.equal(value.prompts(), 0);
});

test("cancel of an already-canceled task stays harmless", async () => {
  const value = await setup();
  const canceled = await value.runner.cancel(value.taskId);
  assert.equal(canceled.status, "canceled");
  await tick();

  const again = await value.runner.cancel(value.taskId);
  assert.equal(again.status, "canceled");
  assert.equal(again.terminalAt, canceled.terminalAt);
  assert.equal(again.updatedAt, canceled.updatedAt);
});

test("host status changes never move a task out of any terminal status", async () => {
  const statuses = [
    "completed", "partially_completed", "failed", "canceled", "expired",
  ] as const;
  for (const status of statuses) {
    for (const requested of ["paused", "canceled", "expired", "failed"] as const) {
      const value = await setup();
      const before = await terminal(value, status);
      await tick();
      const label = `${status} -> ${requested}`;
      if (requested === status || requested === "canceled") {
        const next = await value.services.tasks.setHostStatus(value.taskId, requested);
        assert.deepEqual(next, before, label);
      } else {
        await assert.rejects(
          value.services.tasks.setHostStatus(value.taskId, requested), TERMINAL_ERROR, label,
        );
      }
      assert.deepEqual(await value.services.tasks.get(value.taskId), before, label);
    }
  }
});

test("pause then resume of a running task still works", async () => {
  const value = await setup();
  await value.services.tasks.startRun({ taskId: value.taskId, wakeCause: "user" });

  const paused = await value.runner.pause(value.taskId);
  assert.equal(paused.status, "paused");
  assert.equal(paused.terminalAt, null);
  assert.equal(paused.activeRunId, null);
  await assert.rejects(value.services.tasks.getActiveRun(value.taskId));

  const resumed = await value.runner.resume(value.taskId);
  assert.equal(value.prompts(), 1);
  assert.equal(resumed.status, "completed");
  assert.notEqual(resumed.terminalAt, null);
});
