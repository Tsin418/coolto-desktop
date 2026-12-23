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

// A second task used to run in the chat of the first: its run read the other task's messages and
// wrote its results below them.
test("a task gets a chat of its own when the chat it was prepared in belongs to another task", async () => {
  const { services } = setup();
  const named: string[][] = [];
  let created = 0;
  const proposals = new AgentTaskProposalService(services,
    async (...input) => { named.push(input); }, async () => `new-chat-${++created}`);
  const prepare = (goal: string) => proposals.prepare({
    conversationId: "conversation", goal, allowedDomains: [], blockedDomains: [],
    allowedActions: ["task.lifecycle"], jobCriteria: {}, assetPolicy: {}, answerPolicy: {},
    unattended: true, expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  } as never);
  const chatOf = async (taskId: string) => (await services.tasks.get(taskId)).conversationId;

  // Both cards are accepted in the same moment.
  const [first, second] = await Promise.all(
    [prepare("Watch deadlines"), prepare("Find jobs")].map((view) => proposals.execute(view.id)));
  assert.equal(await chatOf(first!), "conversation");
  assert.equal(await chatOf(second!), "new-chat-1");
  assert.deepEqual(named, [["conversation", "Watch deadlines"], ["new-chat-1", "Find jobs"]]);

  // The same goal beside a task that is still open is a second task as well.
  assert.equal(await chatOf(await proposals.execute(prepare("Watch deadlines").id)), "new-chat-2");

  // Starting a finished task over stays where its story is.
  const own = new AgentTaskProposalService(services, undefined, async () => "unused");
  await services.tasks.setHostStatus(second!, "canceled");
  const retry = own.prepare({ ...prepare("Find jobs").input, conversationId: "new-chat-1" });
  assert.equal(await chatOf(await own.execute(retry.id)), "new-chat-1");
  assert.equal(created, 2);
});
