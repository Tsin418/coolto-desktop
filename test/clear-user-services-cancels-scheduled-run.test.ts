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
import { clearUserServices } from "../src/desktop/main/clear-user-services.js";

const OWNER_ID = "owner-clear-scheduled";
const EXITING = "运行时正在退出，请稍候再试";

async function setup() {
  const services = new AgentHarnessServices(OWNER_ID, new AgentHarnessStateRepository(
    OWNER_ID, new MemoryAgentHarnessStatePersistence(),
  ));
  const task = await services.tasks.create("conversation-loop", "Follow up applications");
  const now = Date.now();
  await services.grants.create({
    ownerId: OWNER_ID, taskId: task.id, taskGoalHash: task.goalHash,
    allowedDomains: ["jobs.example"], blockedDomains: [],
    allowedActions: ["task.lifecycle", "browser.read"],
    jobCriteria: { loopKind: "mail_app_schedule" }, assetPolicy: {}, answerPolicy: {},
    submissionBudget: {}, unattended: true, validFrom: new Date(now - 1_000).toISOString(),
    expiresAt: new Date(now + 86_400_000).toISOString(), policyVersion: "v1",
    confirmedByUserAt: new Date(now).toISOString(),
  });
  const started = Promise.withResolvers<void>();
  // Like DesktopAgentRuntime: a canceled prompt returns normally, quiesce() closes the
  // gate, cancels and waits for idle, and a prompt after that is refused as exiting.
  const agent = {
    accepting: true,
    cancel: () => undefined as void,
    idle: Promise.resolve(),
    prompts: 0,
    async prompt(): Promise<void> {
      if (!agent.accepting) throw new Error(EXITING);
      agent.prompts += 1;
      const done = Promise.withResolvers<void>();
      agent.cancel = () => done.resolve();
      agent.idle = done.promise;
      started.resolve();
      await done.promise; // a long autonomous run that only ends when canceled
    },
    async quiesce(): Promise<void> {
      agent.accepting = false;
      agent.cancel();
      await agent.idle;
    },
  };
  const runner = new AgentTaskRunner(services, {
    prompt: () => agent.prompt(),
    cancel: () => agent.cancel(),
    revokeBrowserAccess: () => undefined,
  });
  const scheduler = new AgentTaskScheduler(services, runner);
  const current = {
    agentTaskScheduler: scheduler,
    agentTasks: runner,
    reminderScheduler: { quiesce: async () => undefined },
    agent,
    selectedFiles: { clear: () => undefined },
    deliveryResumeFiles: { clearStaging: async () => undefined },
    agentHarness: services,
  };
  return { services, task, agent, runner, scheduler, current, started };
}

function clear(current: unknown, reason: "window_closed" | "account_changed") {
  return clearUserServices({
    current: current as never, reason,
    browser: { revokeWriteAccess: () => undefined } as never,
    status: { clear: () => undefined } as never,
  });
}

async function settlesWithin(promise: Promise<unknown>, ms: number): Promise<boolean> {
  return Promise.race([
    promise.then(() => true),
    new Promise<boolean>((resolve) => setTimeout(() => resolve(false), ms)),
  ]);
}

for (const reason of ["account_changed", "window_closed"] as const) {
  test(`${reason} cancels a scheduler-started run instead of waiting for it`, async () => {
    const value = await setup();
    const tick = value.scheduler.tick();
    await value.started.promise;
    const cleared = clear(value.current, reason);
    const settled = await settlesWithin(cleared, 1_000);
    value.agent.cancel(); // let a stuck run end so the test can exit
    await cleared;
    await tick;
    assert.equal(settled, true, "teardown is stuck behind the autonomous run");

    const after = await value.services.tasks.get(value.task.id);
    // An inbox check goes on by itself the next time the app opens; without its grant it cannot.
    assert.equal(after.status, reason === "window_closed" ? "waiting" : "paused",
      "a run cut short by teardown is parked, not failed");
    assert.equal(after.activeRunId, null);
    const runs = await value.services.tasks["repository"].read((state) => state.runs);
    assert.deepEqual(runs.map((run) => run.status), ["canceled"]);
    const grant = await value.services.grants.getActive(value.task.id);
    assert.equal(Boolean(grant.revocation), reason === "account_changed");
    await value.scheduler.tick();
    assert.equal(value.agent.prompts, 1, "no wake after teardown");
  });
}

test("a start that loses the race with runtime exit is parked, not failed", async () => {
  const value = await setup();
  value.agent.accepting = false;
  await assert.rejects(value.runner.start(value.task.id), { message: EXITING });
  const queued = await value.services.tasks.get(value.task.id);
  assert.equal(queued.status, "paused");
  assert.equal(queued.terminalAt, null);

  value.agent.accepting = true;
  await value.services.tasks.startRun({ taskId: value.task.id, wakeCause: "user" });
  await new TaskLifecycleController(value.task.conversationId, value.services).wait({
    reason: "external_event", eventTypes: [], summary: "wait for mail",
  });
  await value.services.events.enqueue({
    taskId: value.task.id, source: "system", type: "mail.received", trust: "trusted_system",
    occurredAt: new Date().toISOString(), dedupeKey: "mail:exit-race",
    payloadRef: null, payloadHash: value.task.goalHash,
  });
  value.agent.accepting = false;
  await assert.rejects(value.runner.resumeFromEvents(value.task.id), { message: EXITING });
  const waiting = await value.services.tasks.get(value.task.id);
  assert.equal(waiting.status, "waiting");
  assert.deepEqual(waiting.waiting?.eventTypes, []);
});
