import assert from "node:assert/strict";
import test from "node:test";

import { AgentHarnessServices } from "../src/agent-task/agent-harness-services.js";
import {
  AgentHarnessStateRepository,
  MemoryAgentHarnessStatePersistence,
} from "../src/agent-task/agent-harness-state-repository.js";
import { AgentTaskProposalService } from "../src/desktop/main/agent-task/agent-task-proposal-service.js";

function setup() {
  const services = new AgentHarnessServices(
    "owner", new AgentHarnessStateRepository("owner", new MemoryAgentHarnessStatePersistence()));
  const proposals = new AgentTaskProposalService(services);
  const view = proposals.prepare({
    conversationId: "conversation", goal: "Watch deadlines", allowedDomains: [], blockedDomains: [],
    allowedActions: ["task.lifecycle"], jobCriteria: {}, assetPolicy: {}, answerPolicy: {},
    unattended: true, expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  } as never);
  return { services, proposals, view };
}

// A double click on "execute" used to pass the executed check twice before the first
// provision finished, creating two tasks and two delegation grants.
test("executing one proposal twice at once provisions a single task", async () => {
  const { services, proposals, view } = setup();
  const ids = await Promise.all([proposals.execute(view.id), proposals.execute(view.id)]);
  assert.equal(ids[0], ids[1]);
  assert.equal((await services.tasks.list()).length, 1);
  assert.equal(await proposals.execute(view.id), ids[0]);
});

test("the chat of a new task gets the goal as its name, and a failed naming keeps the task", async () => {
  const { services } = setup();
  const named: string[][] = [];
  const proposals = new AgentTaskProposalService(services, async (...input) => {
    named.push(input);
    throw new Error("locked");
  });
  const view = proposals.prepare({
    conversationId: "conversation", goal: "Watch deadlines", allowedDomains: [], blockedDomains: [],
    allowedActions: ["task.lifecycle"], jobCriteria: {}, assetPolicy: {}, answerPolicy: {},
    unattended: true, expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  } as never);
  assert.ok(await proposals.execute(view.id));
  assert.deepEqual(named, [["conversation", "Watch deadlines"]]);
});
