import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { AgentHarnessServices } from "../src/agent-task/agent-harness-services.js";
import {
  AgentHarnessStateRepository, MemoryAgentHarnessStatePersistence,
} from "../src/agent-task/agent-harness-state-repository.js";
import { AgentTaskRunner } from "../src/agent-task/agent-task-runner.js";

const OWNER_ID = "owner-stop-in-chat";

async function endedRun(answer: { stoppedByUser: boolean } | void) {
  const services = new AgentHarnessServices(OWNER_ID, new AgentHarnessStateRepository(
    OWNER_ID, new MemoryAgentHarnessStatePersistence(),
  ));
  const task = await services.tasks.create("conversation-task", "Check my applications");
  const now = Date.now();
  await services.grants.create({
    ownerId: OWNER_ID, taskId: task.id, taskGoalHash: task.goalHash,
    allowedDomains: [], blockedDomains: [], allowedActions: ["task.lifecycle"],
    jobCriteria: {}, assetPolicy: {}, answerPolicy: {}, submissionBudget: {},
    unattended: false, validFrom: new Date(now - 1_000).toISOString(),
    expiresAt: new Date(now + 86_400_000).toISOString(), policyVersion: "v1",
    confirmedByUserAt: new Date(now).toISOString(),
  });
  const runner = new AgentTaskRunner(services, {
    prompt: async () => answer, cancel: () => undefined, revokeBrowserAccess: () => undefined,
  });
  return { runner, task: await runner.start(task.id) };
}

// The chat said "本次运行已停止", the task page "失败: Agent 没有说明结果就结束了" for the same run.
test("a task stopped with the button in its chat is paused and can go on", async () => {
  const { runner, task } = await endedRun({ stoppedByUser: true });
  assert.equal(task.status, "paused");
  assert.equal(task.terminalAt, null);
  assert.equal((await runner.resume(task.id)).status, "paused");
});

test("a model that just ends without a result still fails the task", async () => {
  assert.equal((await endedRun({ stoppedByUser: false })).task.status, "failed");
  assert.equal((await endedRun()).task.status, "failed");
});

test("the app tells the runner that the run was stopped", () => {
  const source = readFileSync(new URL("../src/desktop/main/agent-task/create-agent-task-runner.ts", import.meta.url), "utf8");
  assert.match(source, /stoppedByUser: lastRun\?\.status === "cancelled"/u);
});
