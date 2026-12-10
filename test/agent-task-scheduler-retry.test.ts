import assert from "node:assert/strict";
import test from "node:test";

import { AgentHarnessServices } from "../src/agent-task/agent-harness-services.js";
import { AgentTaskRunner } from "../src/agent-task/agent-task-runner.js";
import { AgentTaskScheduler } from "../src/agent-task/agent-task-scheduler.js";
import {
  AgentHarnessStateRepository,
  MemoryAgentHarnessStatePersistence,
} from "../src/agent-task/agent-harness-state-repository.js";
import { TaskLifecycleController } from "../src/agent-task/task-lifecycle-controller.js";

async function waitingTimerTask(grantLifetimeMs: number) {
  const services = new AgentHarnessServices(
    "owner", new AgentHarnessStateRepository("owner", new MemoryAgentHarnessStatePersistence()),
  );
  const task = await services.tasks.create("conversation", "Watch mail");
  const now = Date.now();
  await services.grants.create({
    ownerId: "owner", taskId: task.id, taskGoalHash: task.goalHash,
    allowedDomains: ["mail.example"], blockedDomains: [],
    allowedActions: ["task.lifecycle", "browser.read"],
    jobCriteria: {}, assetPolicy: {}, answerPolicy: {}, submissionBudget: {},
    unattended: true, validFrom: new Date(now - 1000).toISOString(),
    expiresAt: new Date(now + grantLifetimeMs).toISOString(), policyVersion: "be2-v1",
    confirmedByUserAt: new Date(now).toISOString(),
  });
  await services.tasks.startRun({ taskId: task.id, wakeCause: "user" });
  const wakeAfter = new Date(now + 1_000).toISOString();
  await new TaskLifecycleController("conversation", services)
    .wait({ reason: "timer", wakeAfter, summary: "poll mail" });
  return { services, task, wakeAt: Date.parse(wakeAfter) + 1 };
}

function runnerFor(services: AgentHarnessServices, prompt: () => Promise<void>) {
  const changed: string[] = [];
  const runner = new AgentTaskRunner(services, {
    prompt, cancel: () => undefined, revokeBrowserAccess: () => undefined,
  }, (task) => { changed.push(task.status); });
  return { runner, changed };
}

test("a waiting task whose grant lapsed expires without opening the browser", async () => {
  const { services, task } = await waitingTimerTask(60_000);
  const prepared: string[] = [];
  const { runner, changed } = runnerFor(services, async () => {
    throw new Error("must not run");
  });
  const scheduler = new AgentTaskScheduler(services, runner, async (id) => { prepared.push(id); });
  await scheduler.tick(Date.now() + 120_000);
  assert.deepEqual(prepared, []);
  assert.equal((await services.tasks.get(task.id)).status, "expired");
  assert.deepEqual(changed, ["expired"]);
  await scheduler.tick(Date.now() + 121_000);
  assert.deepEqual(prepared, []);
});

test("a failing wake backs off instead of re-preparing the browser every second", async () => {
  const { services, task, wakeAt } = await waitingTimerTask(10 * 60 * 60_000);
  const prepared: number[] = [];
  const { runner } = runnerFor(services, async () => undefined);
  // Simulates a changed Profile: resume refuses until the user re-confirms.
  runner.resumeFromEvents = async () => { throw new Error("Profile 已变化"); };
  const scheduler = new AgentTaskScheduler(services, runner, async () => {
    prepared.push(prepared.length);
  });
  for (let second = 0; second < 10; second += 1) await scheduler.tick(wakeAt + second * 1_000);
  assert.equal(prepared.length, 1);
  await scheduler.tick(wakeAt + 15_000);
  assert.equal(prepared.length, 2);
  await scheduler.tick(wakeAt + 30_000);
  assert.equal(prepared.length, 2, "second failure doubles the delay");
  await scheduler.tick(wakeAt + 45_001);
  assert.equal(prepared.length, 3);
  assert.equal((await services.tasks.get(task.id)).status, "waiting");
});

test("a successful wake clears the backoff", async () => {
  const { services, task, wakeAt } = await waitingTimerTask(10 * 60 * 60_000);
  let failures = 1;
  const lifecycle = new TaskLifecycleController("conversation", services);
  const { runner } = runnerFor(services, async () => {
    await lifecycle.complete({ partial: false, summary: "handled" });
  });
  const resume = runner.resumeFromEvents.bind(runner);
  runner.resumeFromEvents = async (id, cause) => {
    if (failures > 0) { failures -= 1; throw new Error("browser unavailable"); }
    return resume(id, cause);
  };
  const scheduler = new AgentTaskScheduler(services, runner);
  await scheduler.tick(wakeAt);
  assert.equal((await services.tasks.get(task.id)).status, "waiting");
  await scheduler.tick(wakeAt + 15_000);
  assert.equal((await services.tasks.get(task.id)).status, "completed");
});
