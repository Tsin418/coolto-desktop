import assert from "node:assert/strict";
import test from "node:test";

import { AgentHarnessServices } from "../src/agent-task/agent-harness-services.js";
import { AgentTaskRunner } from "../src/agent-task/agent-task-runner.js";
import { AgentTaskScheduler } from "../src/agent-task/agent-task-scheduler.js";
import {
  AgentHarnessStateRepository, MemoryAgentHarnessStatePersistence,
} from "../src/agent-task/agent-harness-state-repository.js";
import { TaskLifecycleController } from "../src/agent-task/task-lifecycle-controller.js";
import { reviveLostApprovals } from "../src/agent-task/revive-lost-approvals.js";

async function waiting(loopKind: string, reason: "approval" | "answer" = "approval") {
  const services = new AgentHarnessServices(
    "owner", new AgentHarnessStateRepository("owner", new MemoryAgentHarnessStatePersistence()),
  );
  const task = await services.tasks.create("conversation", "Watch mail");
  const now = Date.now();
  await services.grants.create({
    ownerId: "owner", taskId: task.id, taskGoalHash: task.goalHash,
    allowedDomains: [], blockedDomains: [], allowedActions: ["task.lifecycle", "mail.read"],
    jobCriteria: { loopKind }, assetPolicy: {}, answerPolicy: {}, submissionBudget: {},
    unattended: true, validFrom: new Date(now - 1000).toISOString(),
    expiresAt: new Date(now + 60 * 60_000).toISOString(), policyVersion: "be2-v1",
    confirmedByUserAt: new Date(now).toISOString(),
  });
  await services.tasks.startRun({ taskId: task.id, wakeCause: "user" });
  await new TaskLifecycleController("conversation", services).wait({
    reason, summary: "card", eventTypes: ["approval.accepted", "approval.rejected"],
  });
  return { services, taskId: task.id };
}

for (const kind of ["mail_app_schedule", "resume_job_apply", "risk_deadline_watch", "a task made in a chat"]) {
test(`after a restart a task whose card is gone runs again and is told why (${kind})`, async () => {
  const { services, taskId } = await waiting(kind);
  await reviveLostApprovals(services);
  const revived = await services.tasks.get(taskId);
  assert.equal(revived.status, "waiting");
  assert.equal(revived.waiting?.reason, "timer");
  assert.equal(await services.tasks.lastReport(taskId), null, "the page shows no internal code");

  const prompts: string[] = [];
  const runner = new AgentTaskRunner(services, {
    prompt: async (_conversation, text) => { prompts.push(text); },
    cancel: () => undefined, revokeBrowserAccess: () => undefined,
  }, () => undefined);
  await new AgentTaskScheduler(services, runner).tick(Date.parse(revived.waiting!.wakeAfter!) + 1);
  assert.equal(prompts.length, 1);
  assert.match(prompts[0]!, /system\.approval_card_lost/u);
  assert.doesNotMatch(prompts[0]!, /approval\.accepted|approval\.rejected/u, "nobody decided anything");
});
}

test("other waits and a decision that was already made stay as they are", async () => {
  const other = await waiting("mail_app_schedule", "answer");
  await reviveLostApprovals(other.services);
  assert.equal((await other.services.tasks.get(other.taskId)).waiting?.reason, "answer");
  const { services, taskId } = await waiting("mail_app_schedule");
  await services.events.enqueue({
    taskId, source: "approval", type: "approval.accepted", trust: "trusted_system",
    occurredAt: new Date().toISOString(), dedupeKey: "approval:1:accepted", payloadRef: null, payloadHash: "hash",
  });
  await reviveLostApprovals(services);
  assert.equal((await services.tasks.get(taskId)).waiting?.reason, "approval");
});
