import assert from "node:assert/strict";
import test from "node:test";

import { AgentHarnessServices } from "../src/agent-task/agent-harness-services.js";
import {
  AgentHarnessStateRepository,
  MemoryAgentHarnessStatePersistence,
} from "../src/agent-task/agent-harness-state-repository.js";
import { ManagedTaskPolicyHooks } from "../src/agent-task/managed-task-policy-hooks.js";
import type { BrowserAgentController, BrowserAgentTab } from "../src/browser/agent-control-types.js";
import { applyToolCapabilities } from "../src/tools/tool-capabilities.js";

function tab(id: string, url: string): BrowserAgentTab {
  return { id, url, title: id, isActive: true, isLoading: false, canGoBack: false, canGoForward: false };
}

/** `onTokenIssued` stands for the user (or the page) acting while the host is saving the token. */
async function setup(onTokenIssued: (setActive: (value: BrowserAgentTab) => void) => void) {
  const ownerId = "owner";
  const services = new AgentHarnessServices(
    ownerId, new AgentHarnessStateRepository(ownerId, new MemoryAgentHarnessStatePersistence()),
  );
  const task = await services.tasks.create("conversation", "Browse jobs");
  const now = Date.now();
  await services.grants.create({
    ownerId, taskId: task.id, taskGoalHash: task.goalHash,
    allowedDomains: ["jobs.example"], blockedDomains: [], allowedActions: ["browser.control"],
    jobCriteria: {}, assetPolicy: {}, answerPolicy: {}, submissionBudget: {}, unattended: true,
    validFrom: new Date(now - 1_000).toISOString(), expiresAt: new Date(now + 60_000).toISOString(),
    policyVersion: "v1", confirmedByUserAt: new Date(now).toISOString(),
  });
  await services.tasks.startRun({ taskId: task.id, wakeCause: "user" });
  let active = tab("tab-jobs", "https://jobs.example/list");
  const issue = services.ledger.issue.bind(services.ledger);
  services.ledger.issue = async (draft) => {
    const token = await issue(draft);
    onTokenIssued((value) => { active = value; });
    return token;
  };
  const grantedOn: string[] = [];
  const hooks = new ManagedTaskPolicyHooks({
    conversationId: "conversation", services,
    browser: { getActiveTab: () => active, listTabs: () => [active] } as BrowserAgentController,
    tools: applyToolCapabilities([{
      name: "browser_reload", label: "reload", description: "", parameters: {} as never,
      execute: async () => ({ content: [], details: {} }),
    }]),
    sitePolicyAllows: () => true,
    grantBrowserAccess: () => { grantedOn.push(active.url!); },
    revokeBrowserAccess: () => undefined,
  });
  const toolCall = { type: "toolCall" as const, name: "browser_reload", id: "call-1", arguments: {} };
  const result = await hooks.beforeToolCall({
    toolCall, args: {}, assistantMessage: { content: [toolCall] } as never, context: {} as never,
  });
  return { services, task, result, grantedOn };
}

for (const [label, next] of [
  ["another tab", tab("tab-bank", "https://bank.example/account")],
  ["another site in the same tab", tab("tab-jobs", "https://bank.example/account")],
] as const) {
  test(`access is refused when ${label} became active after the policy check`, async () => {
    const { services, task, result, grantedOn } = await setup((setActive) => setActive(next));
    assert.deepEqual(grantedOn, [], "the grant would have landed on a page the policy never saw");
    assert.equal(result?.block, true);
    const [receipt] = await services.ledger.listReceipts(task.id);
    assert.equal(receipt?.status, "blocked");
    assert.equal(receipt?.errorCode, "browser_target_changed");
    const decision = (await services.policyDecisions.list(task.id)).at(-1);
    assert.equal(decision?.decision, "block");
    assert.equal(decision?.reasonCode, "browser_target_changed");
  });
}

test("access is granted when the page stayed the same", async () => {
  const { result, grantedOn } = await setup(() => undefined);
  assert.equal(result, undefined);
  assert.deepEqual(grantedOn, ["https://jobs.example/list"]);
});
