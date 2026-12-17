import assert from "node:assert/strict";
import test from "node:test";

import { AgentHarnessServices } from "../src/agent-task/agent-harness-services.js";
import {
  AgentHarnessStateRepository,
  MemoryAgentHarnessStatePersistence,
} from "../src/agent-task/agent-harness-state-repository.js";
import { AgentTaskRunner } from "../src/agent-task/agent-task-runner.js";
import { AgentTaskScheduler } from "../src/agent-task/agent-task-scheduler.js";
import { TaskLifecycleController } from "../src/agent-task/task-lifecycle-controller.js";

const OWNER_ID = "owner-stale-pause";

async function grant(services: AgentHarnessServices, taskId: string, goalHash: string, loopKind?: string) {
  const now = Date.now();
  await services.grants.create({
    ownerId: OWNER_ID, taskId, taskGoalHash: goalHash,
    allowedDomains: ["jobs.example"], blockedDomains: [],
    allowedActions: ["task.lifecycle", "browser.read"],
    jobCriteria: loopKind ? { loopKind } : {}, assetPolicy: {}, answerPolicy: {},
    submissionBudget: {}, unattended: true, validFrom: new Date(now - 1_000).toISOString(),
    expiresAt: new Date(now + 86_400_000).toISOString(), policyVersion: "v1",
    confirmedByUserAt: new Date(now).toISOString(),
  });
}

// One tick awaits a whole autonomous run; a task the user paused meanwhile must not
// be woken from the tick's old task list.
test("a task paused during another task's scheduled run is not restarted by the same tick", async () => {
  const services = new AgentHarnessServices(OWNER_ID, new AgentHarnessStateRepository(
    OWNER_ID, new MemoryAgentHarnessStatePersistence(),
  ));
  const watcher = await services.tasks.create("conversation-watch", "Watch mail");
  await grant(services, watcher.id, watcher.goalHash);
  await services.tasks.startRun({ taskId: watcher.id, wakeCause: "user" });
  await new TaskLifecycleController("conversation-watch", services).wait({
    reason: "timer", wakeAfter: new Date(Date.now() + 50).toISOString(), summary: "poll",
  });
  await new Promise((resolve) => setTimeout(resolve, 60));
  // Newer, so the tick handles the loop first and the due watcher after it.
  const loop = await services.tasks.create("conversation-loop", "Follow up");
  await grant(services, loop.id, loop.goalHash, "application_follow_up");

  const prompts: string[] = [];
  const loopRunning = Promise.withResolvers<void>();
  const finishLoop = Promise.withResolvers<void>();
  const runner = new AgentTaskRunner(services, {
    prompt: async (conversationId) => {
      prompts.push(conversationId);
      if (conversationId === "conversation-loop") {
        loopRunning.resolve();
        await finishLoop.promise;
      }
      await new TaskLifecycleController(conversationId, services)
        .complete({ partial: false, summary: "done" });
    },
    cancel: () => undefined,
    revokeBrowserAccess: () => undefined,
  });
  const scheduler = new AgentTaskScheduler(services, runner);
  const tick = scheduler.tick();
  await loopRunning.promise;
  assert.equal((await runner.pause(watcher.id)).status, "paused");
  finishLoop.resolve();
  await tick;

  assert.deepEqual(prompts, ["conversation-loop"]);
  const after = await services.tasks.get(watcher.id);
  assert.equal(after.status, "paused");
  assert.equal(after.activeRunId, null);
  assert.deepEqual(await services.events.pending(watcher.id), [],
    "no timer wake is queued for a task that is no longer waiting");
});

test("a wake for a task that left waiting is refused even if the runner is called", async () => {
  const services = new AgentHarnessServices(OWNER_ID, new AgentHarnessStateRepository(
    OWNER_ID, new MemoryAgentHarnessStatePersistence(),
  ));
  const task = await services.tasks.create("conversation-paused", "Watch mail");
  await grant(services, task.id, task.goalHash);
  await services.tasks.startRun({ taskId: task.id, wakeCause: "user" });
  await services.tasks.setHostStatus(task.id, "paused");
  await services.events.enqueue({
    taskId: task.id, source: "timer", type: "timer.ready", trust: "trusted_system",
    occurredAt: new Date().toISOString(), dedupeKey: "timer:stale",
    payloadRef: null, payloadHash: task.goalHash,
  });
  const runner = new AgentTaskRunner(services, {
    prompt: async () => assert.fail("a paused task must not be woken by the scheduler"),
    cancel: () => undefined,
    revokeBrowserAccess: () => undefined,
  });
  await assert.rejects(runner.resumeFromEvents(task.id));
  assert.equal((await services.tasks.get(task.id)).status, "paused");
});
