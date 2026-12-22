import assert from "node:assert/strict";
import test from "node:test";

import { AgentHarnessServices } from "../src/agent-task/agent-harness-services.js";
import {
  AgentHarnessStateRepository, MemoryAgentHarnessStatePersistence,
} from "../src/agent-task/agent-harness-state-repository.js";
import { AgentTaskRunner } from "../src/agent-task/agent-task-runner.js";
import type { AgentTaskV1 } from "../src/agent-task/task-types.js";

test("the host learns that a task runs when it starts, not when it is over", async () => {
  // The browser window shows one task and offers 我来操作 and 停止 for it. Without this it kept
  // showing the task before, so the running one could not be taken over and 停止 hit the other.
  const services = new AgentHarnessServices("owner",
    new AgentHarnessStateRepository("owner", new MemoryAgentHarnessStatePersistence()));
  const now = Date.now();
  const { task } = await services.tasks.provision({
    conversationId: "conversation", goal: "Find roles",
    grant: {
      allowedDomains: ["jobs.example"], blockedDomains: [],
      allowedActions: ["browser.read", "task.lifecycle"],
      jobCriteria: {}, assetPolicy: {}, answerPolicy: {}, connectorPolicy: {},
      submissionBudget: {}, unattended: true,
      validFrom: new Date(now - 1_000).toISOString(),
      expiresAt: new Date(now + 86_400_000).toISOString(), policyVersion: "test",
    },
    confirmedByUserAt: new Date(now).toISOString(),
  });
  const announced: AgentTaskV1[] = [];
  let duringRun: string[] = [];
  const runner = new AgentTaskRunner(services, {
    prompt: async () => { duringRun = announced.map((value) => `${value.id} ${value.status}`); },
    cancel: () => undefined, revokeBrowserAccess: () => undefined,
  }, async (value) => { announced.push(value); });
  await runner.start(task.id);
  assert.deepEqual(duringRun, [`${task.id} running`]);
});
