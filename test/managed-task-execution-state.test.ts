import assert from "node:assert/strict";
import test from "node:test";

import { AgentHarnessServices } from "../src/agent-task/agent-harness-services.js";
import { AgentHarnessStateRepository, MemoryAgentHarnessStatePersistence } from "../src/agent-task/agent-harness-state-repository.js";
import { ManagedTaskExecutionState } from "../src/agent-task/managed-task-execution-state.js";
import type { ActionTokenV1 } from "../src/agent-task/receipt-types.js";
import type { BrowserAgentController } from "../src/browser/agent-control-types.js";

const URL_A = "https://jobs.example.com/1/apply";

test("task switching clears observation and late call state", async () => {
  const ownerId = "owner-task-switch";
  const conversationId = "conversation-task-switch";
  const services = new AgentHarnessServices(ownerId, new AgentHarnessStateRepository(ownerId, new MemoryAgentHarnessStatePersistence()));
  const task = await services.tasks.create(conversationId, "Task A");
  const now = Date.now();
  await services.grants.create({
    ownerId, taskId: task.id, taskGoalHash: task.goalHash, allowedDomains: ["jobs.example.com"], blockedDomains: [],
    allowedActions: ["browser.read", "browser.write", "task.lifecycle"], jobCriteria: {}, assetPolicy: {}, answerPolicy: {},
    submissionBudget: {}, unattended: false, validFrom: new Date(now - 1_000).toISOString(),
    expiresAt: new Date(now + 60_000).toISOString(), policyVersion: "test", confirmedByUserAt: new Date(now).toISOString(),
  });
  const run = await services.tasks.startRun({ taskId: task.id, wakeCause: "user" });
  const browser = { getActiveTab: () => ({ id: "tab-1", title: "Apply", url: URL_A }) } as unknown as BrowserAgentController;
  const state = new ManagedTaskExecutionState(conversationId, services, browser);
  const after = (id: string, name: string, text: string) => state.after({
    toolCall: { type: "toolCall", name, id, arguments: {} }, args: {}, assistantMessage: {} as never, context: {} as never,
    result: { content: [], details: { tab: { id: "tab-1", url: URL_A }, page: { text } } }, isError: false,
  });

  state.start("snapshot-a", { taskId: task.id, runId: run.id, toolName: "browser_snapshot" });
  await after("snapshot-a", "browser_snapshot", "form");
  const seen = state.observation(run.id, "tab-1", URL_A).hash;
  assert.ok(seen);

  const token: ActionTokenV1 = {
    version: 1, id: "late-token", ownerId, taskId: task.id, runId: run.id, toolName: "browser_click", requestHash: "request",
    grantHash: "grant", targetOrigin: "https://jobs.example.com", tabId: "tab-1", observationHash: seen,
    expiresAt: new Date(now + 60_000).toISOString(), consumedAt: null, receiptId: null,
  };
  state.start("late-snapshot", { taskId: task.id, runId: run.id, toolName: "browser_snapshot" });
  state.start("late-click", { taskId: task.id, runId: run.id, toolName: "browser_click" });
  state.bindAction("late-click", token, null);
  state.resetForTask("task-b");
  assert.equal(state.observation(run.id, "tab-1", URL_A).hash, null);

  // Both answers belong to the task before: neither becomes something the new one has seen or done.
  await after("late-snapshot", "browser_snapshot", "late");
  assert.equal(state.observation(run.id, "tab-1", URL_A).hash, null);
  assert.equal(await after("late-click", "browser_click", "late"), false);
});
