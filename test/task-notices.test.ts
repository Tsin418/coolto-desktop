import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

import { AgentHarnessServices } from "../src/agent-task/agent-harness-services.js";
import { AgentHarnessStateRepository, MemoryAgentHarnessStatePersistence } from "../src/agent-task/agent-harness-state-repository.js";
import { AgentTaskRunner } from "../src/agent-task/agent-task-runner.js";
import { TaskLifecycleController } from "../src/agent-task/task-lifecycle-controller.js";
import type { AgentTaskV1 } from "../src/agent-task/task-types.js";
import type { ReminderNotificationPort } from "../src/desktop/main/tracker/reminder-scheduler-core.js";

register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  return specifier === "electron"
    ? { url: "data:text/javascript,export const Notification = {};", shortCircuit: true } : next(specifier, context);
}`)}`);
const { systemNotices } = await import("../src/desktop/main/system-notices.js");
const { TaskNotices } = await import("../src/desktop/main/agent-task/task-notices.js");

function task(over: Partial<AgentTaskV1>): AgentTaskV1 {
  return {
    version: 1, id: "task", ownerId: "owner", conversationId: "chat", capabilityProfile: "browser_enhance",
    goal: "给星河科技投前端岗位", goalHash: "h", grantId: "g", status: "running", waiting: null,
    activeRunId: null, latestCheckpointId: "c1", createdAt: "2026-12-24T01:00:00.000Z",
    updatedAt: "2026-12-24T01:00:00.000Z", terminalAt: null, ...over,
  };
}
const waiting = (reason: NonNullable<AgentTaskV1["waiting"]>["reason"], checkpoint = "c1") => task({
  status: "waiting", latestCheckpointId: checkpoint, waiting: { reason, wakeAfter: null, eventTypes: [] },
});

function setup() {
  const shown: string[] = [];
  const opened: string[] = [];
  const clicks: Array<() => void> = [];
  const window: string[] = [];
  const notices = new TaskNotices(systemNotices(
    { isMinimized: () => true, restore: () => window.push("restore"), show: () => window.push("show"), focus: () => window.push("focus") },
    (notice) => {
      shown.push(`${notice.title} | ${notice.body}`);
      const port = { once: (_event: string, listener: () => void) => { clicks.push(listener); return port; }, show: () => undefined };
      return port as unknown as ReminderNotificationPort;
    },
  ), (target, id) => { opened.push(`${target} ${id}`); });
  return { clicks, notices, opened, shown, window };
}

test("a task that needs the user says so once for every wait, however often it reports it", () => {
  const { notices, shown } = setup();
  notices.taskChanged(waiting("approval"));
  notices.taskChanged(waiting("approval"));
  notices.taskChanged(task({ status: "running" }));
  notices.taskChanged(waiting("approval")); // handed back unrun: still the same wait
  assert.deepEqual(shown, ["有一步要你确认 | 给星河科技投前端岗位"]);
  notices.taskChanged(waiting("approval", "c2"));
  notices.taskChanged(waiting("takeover", "c3"));
  notices.taskChanged(waiting("answer", "c4"));
  assert.deepEqual(shown.slice(1).map((line) => line.split(" | ")[0]), ["有一步要你确认", "有一步要你来做", "有个问题要你回答"]);
});

test("waiting for a time or for mail is no news, and neither is what the user stopped", () => {
  const { notices, shown } = setup();
  for (const quiet of [waiting("timer"), waiting("external_event"), task({ status: "queued" }),
    task({ status: "paused" }), task({ status: "canceled" }), task({ status: "expired" })]) notices.taskChanged(quiet);
  assert.deepEqual(shown, []);
});

test("a click opens the chat that waits, and the page of a task that ended", () => {
  const { clicks, notices, opened, shown, window } = setup();
  notices.taskChanged(waiting("answer"));
  notices.taskChanged(task({ status: "completed", terminalAt: "2026-12-24T02:00:00.000Z" }));
  notices.taskChanged(task({ status: "completed", terminalAt: "2026-12-24T02:00:00.000Z" }));
  assert.equal(shown.length, 2);
  for (const click of clicks) click();
  assert.deepEqual(opened, ["conversation chat", "task task"]);
  assert.deepEqual(window.slice(0, 3), ["restore", "show", "focus"]);
});

test("the real task runner tells each wait and the end once, a refused start included", async () => {
  const { notices, shown } = setup();
  const services = new AgentHarnessServices("owner", new AgentHarnessStateRepository("owner", new MemoryAgentHarnessStatePersistence()));
  const created = await services.tasks.create("chat", "给星河科技投前端岗位");
  const now = Date.now();
  await services.grants.create({
    ownerId: "owner", taskId: created.id, taskGoalHash: created.goalHash, allowedDomains: ["jobs.example"], blockedDomains: [],
    allowedActions: ["task.lifecycle", "browser.read"], jobCriteria: {}, assetPolicy: {}, answerPolicy: {}, submissionBudget: {},
    unattended: true, validFrom: new Date(now - 1_000).toISOString(), expiresAt: new Date(now + 60_000).toISOString(),
    policyVersion: "v1", confirmedByUserAt: new Date(now).toISOString(),
  });
  const lifecycle = new TaskLifecycleController("chat", services);
  const ask = () => lifecycle.wait({ reason: "approval", eventTypes: ["approval.accepted"], summary: "确认" });
  const busy = async () => { throw new Error("另一个对话正在回复，请等待完成或先停止"); };
  const steps: Array<() => Promise<unknown>> = [ask, busy, ask, () => lifecycle.complete({ partial: false, summary: "好了" })];
  const runner = new AgentTaskRunner(services, {
    prompt: async () => { await steps.shift()!(); }, cancel: () => undefined, revokeBrowserAccess: () => undefined,
  }, (task) => notices.taskChanged(task));
  await runner.start(created.id);
  await assert.rejects(runner.resume(created.id));
  assert.equal(shown.length, 1, "the same wait is not told again");
  await runner.resume(created.id);
  await runner.resume(created.id);
  assert.deepEqual(shown.map((line) => line.split(" | ")[0]), ["有一步要你确认", "有一步要你确认", "后台任务完成了"]);
});
