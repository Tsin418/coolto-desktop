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
import type { AgentTaskV1 } from "../src/agent-task/task-types.js";

const OWNER_ID = "owner-busy";
const TERMINAL = ["completed", "partially_completed", "failed", "canceled", "expired"];
// The refusals DesktopAgentRuntime raises before a prompt begins.
const BUSY_ERRORS = [
  "另一个对话正在回复，请等待完成或先停止",
  "正在处理上一条消息，请稍候再试",
  "Agent 运行期间不能切换工具",
];

async function setup() {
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
  // Another conversation is replying and holds the (global) browser write access.
  const runtime = {
    mode: "busy" as "busy" | "idle" | "fail",
    busyError: BUSY_ERRORS[0]!,
    otherConversationBrowserAccess: true,
    prompts: [] as string[],
    revoked: [] as string[],
  };
  const runner = new AgentTaskRunner(services, {
    prompt: async (_conversationId, content) => {
      if (runtime.mode === "busy") throw new Error(runtime.busyError);
      runtime.prompts.push(content);
      if (runtime.mode === "fail") throw new Error("model provider failed mid-run");
      await new TaskLifecycleController(task.conversationId, services)
        .complete({ partial: false, summary: "done" });
    },
    cancel: () => undefined,
    revokeBrowserAccess: (reason) => {
      runtime.otherConversationBrowserAccess = false;
      runtime.revoked.push(reason);
    },
  });
  return { services, task, runner, runtime };
}

function assertResumable(task: AgentTaskV1, allowed: string[]): void {
  assert.ok(allowed.includes(task.status), `unexpected status ${task.status}`);
  assert.ok(!TERMINAL.includes(task.status));
  assert.equal(task.activeRunId, null);
  assert.equal(task.terminalAt, null);
}

test("a busy runtime leaves a queued task resumable and other browser access intact", async (t) => {
  for (const busyError of BUSY_ERRORS) {
    await t.test(busyError, async () => {
      const value = await setup();
      value.runtime.busyError = busyError;
      await assert.rejects(value.runner.start(value.task.id), { message: busyError });
      assertResumable(await value.services.tasks.get(value.task.id), ["queued", "paused"]);
      assert.equal(value.runtime.otherConversationBrowserAccess, true);
      assert.deepEqual(value.runtime.revoked, []);
      assert.equal(value.runtime.prompts.length, 0);

      value.runtime.mode = "idle";
      const done = await value.runner.resume(value.task.id);
      assert.equal(done.status, "completed");
      assert.equal(value.runtime.prompts.length, 1);
      assert.match(value.runtime.prompts[0]!, /<coolto_agent_task_start \/>/u);
    });
  }
});

test("a busy runtime keeps a paused task paused on user resume", async () => {
  const value = await setup();
  await value.services.tasks.startRun({ taskId: value.task.id, wakeCause: "user" });
  await value.runner.pause(value.task.id);
  value.runtime.revoked.length = 0;
  value.runtime.otherConversationBrowserAccess = true;
  await assert.rejects(value.runner.resume(value.task.id), /另一个对话正在回复/u);
  assertResumable(await value.services.tasks.get(value.task.id), ["paused"]);
  assert.equal(value.runtime.otherConversationBrowserAccess, true);
  value.runtime.mode = "idle";
  assert.equal((await value.runner.resume(value.task.id)).status, "completed");
});

test("a busy runtime hands a waiting task back to the scheduler backoff", async () => {
  const value = await setup();
  const run = await value.services.tasks.startRun({ taskId: value.task.id, wakeCause: "user" });
  const waiting = {
    reason: "timer" as const, eventTypes: [],
    wakeAfter: new Date(Date.now() - 1_000).toISOString(),
  };
  await value.services.tasks.finishRun({
    taskId: value.task.id, runId: run.id, taskStatus: "waiting", waiting, stopReason: "wait",
  });
  const scheduler = new AgentTaskScheduler(value.services, value.runner);
  const now = Date.now();
  await scheduler.tick(now);
  const after = await value.services.tasks.get(value.task.id);
  assertResumable(after, ["waiting"]);
  assert.deepEqual(after.waiting, waiting);
  assert.equal(value.runtime.otherConversationBrowserAccess, true);
  assert.deepEqual(value.runtime.revoked, []);

  value.runtime.mode = "idle";
  await scheduler.tick(now + 1_000);
  assert.equal(value.runtime.prompts.length, 0, "the busy wake is retried with backoff");
  await scheduler.tick(now + 16_000);
  assert.equal(value.runtime.prompts.length, 1);
  assert.match(value.runtime.prompts[0]!, /<coolto_environment_events \/>/u);
  assert.equal((await value.services.tasks.get(value.task.id)).status, "completed");
});

test("a runtime failure after the run started still fails the task", async () => {
  const value = await setup();
  value.runtime.mode = "fail";
  await assert.rejects(value.runner.start(value.task.id), /model provider failed mid-run/u);
  const after = await value.services.tasks.get(value.task.id);
  assert.equal(after.status, "failed");
  assert.equal(after.activeRunId, null);
  assert.deepEqual(value.runtime.revoked, ["task_failed"]);
  await assert.rejects(value.runner.resume(value.task.id), /终态 AgentTask 不能重新运行/u);
});
