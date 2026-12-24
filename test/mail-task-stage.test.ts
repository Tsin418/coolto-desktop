import assert from "node:assert/strict";
import test from "node:test";

import { evaluateDelegationPolicy } from "../src/agent-task/delegation-policy.js";
import { createDefaultStagePolicy, type CapabilityStage } from "../src/agent-task/stage-policy.js";
import { applyToolCapabilities } from "../src/tools/tool-capabilities.js";

const allowedActions = [
  "mail.read", "mail.classify", "tracker.application.read",
  "tracker.application.update", "tracker.interview.update",
  "browser.write", "browser.submit", "tracker.application.create",
];
const grant = {
  id: "grant", taskId: "task", ownerId: "owner", taskGoalHash: "goal", contentHash: "hash",
  allowedDomains: [], blockedDomains: [], allowedActions, unattended: true,
  stagePolicy: createDefaultStagePolicy(allowedActions),
  validFrom: "2026-01-01T00:00:00.000Z", expiresAt: "2099-01-01T00:00:00.000Z",
} as never;

function decide(toolName: string, stage: CapabilityStage) {
  const [tool] = applyToolCapabilities([{
    name: toolName, label: "", description: "", parameters: {} as never,
    execute: async () => ({ content: [], details: {} }),
  }]);
  return evaluateDelegationPolicy({
    ownerId: "owner", taskId: "task", runId: "run", toolCallId: "call", taskGoalHash: "goal",
    requestHash: "request", targetOrigin: null, metadata: (tool as never as { capability: never }).capability,
    grant, revocation: null, unattended: true, freshObservation: true, sitePolicyAllowed: true,
    currentStage: stage, ...(stage === "observe" ? {} : { stageTransitionId: "transition" }),
  });
}

test("a mail task can ask for a confirmation once it has read the mail, and not before", () => {
  for (const name of ["prepare_inbox_application_update", "prepare_inbox_interview_update"]) {
    assert.equal(decide(name, "observe").reasonCode, "stage_scope_not_granted", name);
    assert.equal(decide(name, "prepare").decision, "allow", name);
  }
});

test("real side effects still need an accepted approval", () => {
  const { prepare } = createDefaultStagePolicy(allowedActions);
  for (const scope of ["browser.write", "browser.submit", "tracker.application.create"]) {
    assert.equal(prepare.includes(scope), false, scope);
  }
  assert.equal(decide("prepare_application_submission", "prepare").decision, "block");
});
