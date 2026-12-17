import assert from "node:assert/strict";
import test from "node:test";

import { AgentHarnessServices } from "../src/agent-task/agent-harness-services.js";
import {
  AgentHarnessStateRepository,
  MemoryAgentHarnessStatePersistence,
} from "../src/agent-task/agent-harness-state-repository.js";
import { AiNativeLoopService } from
  "../src/desktop/main/agent-task/ai-native-loop-service.js";

// record_follow_up_draft is deduped per Application and time. Retrying the same
// call (e.g. after a lost tool result) must return the stored draft, not trip the
// spacing check against itself.
test("an identical follow-up retry returns the stored draft", async () => {
  const value = await setup();
  const scheduledFor = new Date(Date.now() + 24 * 3_600_000).toISOString();
  const request = {
    applicationId: "app-1", subject: "Following up", body: "Checking in on my application.",
    scheduledFor, timezone: "Asia/Hong_Kong",
  };
  const first = await value.service.createFollowUp(request);
  const retry = await value.service.createFollowUp({ ...request });
  assert.equal(retry.id, first.id);
  assert.equal((await value.harness.aiNativeArtifacts.list(value.taskId)).length, 1);

  await assert.rejects(value.service.createFollowUp({ ...request, body: "Changed silently" }),
    /尚未达到授权检查间隔/u);
  await assert.rejects(value.service.createFollowUp({
    ...request, scheduledFor: new Date(Date.parse(scheduledFor) + 3_600_000).toISOString(),
  }), /尚未达到授权检查间隔/u);
});

async function setup() {
  const harness = new AgentHarnessServices("owner", new AgentHarnessStateRepository(
    "owner", new MemoryAgentHarnessStatePersistence(),
  ));
  const task = await harness.tasks.create("conversation", "application_follow_up");
  const now = Date.now();
  await harness.grants.create({
    ownerId: "owner", taskId: task.id, taskGoalHash: task.goalHash,
    allowedDomains: [], blockedDomains: [],
    allowedActions: ["application.loop.read", "follow_up.write"],
    jobCriteria: { loopKind: "application_follow_up" }, assetPolicy: { applicationId: "app-1" },
    answerPolicy: {}, connectorPolicy: {}, submissionBudget: {},
    unattended: true, validFrom: new Date(now - 1000).toISOString(),
    expiresAt: new Date(now + 60_000).toISOString(), policyVersion: "be7",
    confirmedByUserAt: new Date(now).toISOString(),
  });
  await harness.tasks.startRun({ taskId: task.id, wakeCause: "user" });
  const service = new AiNativeLoopService("conversation", harness,
    { getApplication: async () => ({ id: "app-1", status: "applied", jdId: null, resumeId: null }) } as never,
    {} as never, {} as never, {} as never, {} as never, {} as never);
  return { harness, service, taskId: task.id };
}
