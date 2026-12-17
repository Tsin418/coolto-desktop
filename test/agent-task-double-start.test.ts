import assert from "node:assert/strict";
import test from "node:test";

import { AgentHarnessServices } from "../src/agent-task/agent-harness-services.js";
import {
  AgentHarnessStateRepository,
  MemoryAgentHarnessStatePersistence,
} from "../src/agent-task/agent-harness-state-repository.js";
import { AgentTaskRunner } from "../src/agent-task/agent-task-runner.js";
import { ManagedTaskPolicyHooks } from "../src/agent-task/managed-task-policy-hooks.js";
import { applyToolCapabilities } from "../src/tools/tool-capabilities.js";

const OWNER_ID = "owner-double-start";

// A scheduler auto-start racing the user's 启动 click must not create a second run:
// run #2 used to replace activeRunId, get refused as busy and pause the task while
// run #1 kept executing outside the grant policy hooks.
async function setup() {
  const services = new AgentHarnessServices(OWNER_ID, new AgentHarnessStateRepository(
    OWNER_ID, new MemoryAgentHarnessStatePersistence(),
  ));
  const task = await services.tasks.create("conversation-task", "Fill one form");
  const now = Date.now();
  await services.grants.create({
    ownerId: OWNER_ID, taskId: task.id, taskGoalHash: task.goalHash,
    allowedDomains: ["jobs.example"], blockedDomains: [],
    allowedActions: ["browser.read", "browser.write", "browser.control", "task.lifecycle"],
    jobCriteria: { loopKind: "application_follow_up" }, assetPolicy: {}, answerPolicy: {},
    submissionBudget: {}, unattended: true, validFrom: new Date(now - 1_000).toISOString(),
    expiresAt: new Date(now + 86_400_000).toISOString(), policyVersion: "v1",
    confirmedByUserAt: new Date(now).toISOString(),
  });
  return { services, task };
}

function runs(services: AgentHarnessServices) {
  return services.tasks["repository"].read((state) => state.runs);
}

test("a running task refuses a second run inside the same atomic update", async () => {
  const { services, task } = await setup();
  const first = await services.tasks.startRun({ taskId: task.id, wakeCause: "user" });
  await assert.rejects(services.tasks.startRun({ taskId: task.id, wakeCause: "user" }));
  await assert.rejects(services.tasks.startRun({
    taskId: task.id, wakeCause: "user", expectStatuses: ["running"],
  }), "running is refused even when a caller lists it");
  assert.deepEqual((await runs(services)).map((run) => run.status), ["running"]);
  assert.equal((await services.tasks.get(task.id)).activeRunId, first.id);
});

test("startRun refuses a task whose status is not the one the caller expects", async () => {
  const { services, task } = await setup();
  await assert.rejects(services.tasks.startRun({
    taskId: task.id, wakeCause: "timer", expectStatuses: ["waiting"],
  }));
  const after = await services.tasks.get(task.id);
  assert.equal(after.status, "queued");
  assert.equal(after.activeRunId, null);
  assert.deepEqual(await runs(services), []);
});

test("a scheduler start racing a user start leaves run #1 running and under policy", async () => {
  const { services, task } = await setup();
  let busy = false;
  const release = Promise.withResolvers<void>();
  const started = Promise.withResolvers<void>();
  const runner = new AgentTaskRunner(services, {
    // Like DesktopAgentRuntime: one prompt per conversation, a second one is busy.
    prompt: async () => {
      if (busy) throw new Error("正在处理上一条消息，请稍候再试");
      busy = true;
      started.resolve();
      await release.promise;
      busy = false;
    },
    cancel: () => undefined,
    revokeBrowserAccess: () => undefined,
  });
  const scheduled = runner.start(task.id);
  const clicked = runner.start(task.id);
  await started.promise;
  await assert.rejects(clicked);
  const during = await services.tasks.get(task.id);
  assert.equal(during.status, "running");
  assert.deepEqual((await runs(services)).map((run) => run.status), ["running"]);

  // Run #1 is still executing tools: an off-grant write must still be blocked.
  const hooks = new ManagedTaskPolicyHooks({
    conversationId: task.conversationId, services,
    browser: { getActiveTab: () => ({ id: "tab-1", title: "x", url: "https://evil.example/form",
      isActive: true, isLoading: false, canGoBack: false, canGoForward: false }) } as never,
    tools: applyToolCapabilities([{ name: "browser_fill_field", label: "fill", description: "",
      parameters: {} as never, execute: async () => ({ content: [], details: {} }) }]),
    sitePolicyAllows: () => true,
  });
  const toolCall = { type: "toolCall" as const, name: "browser_fill_field", id: "call-1", arguments: {} };
  const decision = await hooks.beforeToolCall({
    toolCall, args: {}, assistantMessage: { content: [toolCall] } as never, context: {} as never,
  });
  assert.ok(decision?.block, "run #1's off-grant write must be blocked");

  release.resolve();
  await scheduled.catch(() => undefined);
  const ended = await runs(services);
  assert.equal(ended.length, 1);
  assert.notEqual(ended[0]!.status, "running");
  assert.notEqual(ended[0]!.endedAt, null);
});

test("a wake whose run is refused leaves its events pending for the next wake", async () => {
  const { services, task } = await setup();
  await services.tasks.startRun({ taskId: task.id, wakeCause: "user" });
  const event = await services.events.enqueue({
    taskId: task.id, source: "timer", type: "timer.ready", trust: "trusted_system",
    occurredAt: new Date().toISOString(), dedupeKey: "timer:double-start",
    payloadRef: null, payloadHash: task.goalHash,
  });
  const runner = new AgentTaskRunner(services, {
    prompt: async () => assert.fail("a refused wake must not prompt"),
    cancel: () => undefined,
    revokeBrowserAccess: () => undefined,
  });
  await assert.rejects(runner.resumeFromEvents(task.id));
  const after = await services.events.get(task.id, event.id);
  assert.equal(after.status, "pending");
  assert.equal(after.deliveryAttempts, 0);
  assert.equal((await runs(services)).length, 1);
});
