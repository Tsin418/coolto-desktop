import assert from "node:assert/strict";
import test from "node:test";

import type { ShouldStopAfterTurnContext } from "@earendil-works/pi-agent-core";

import { hasAuthoritativeResumeCompletion } from "../src/agent/terminal-resume-result.js";

const turnWith = (toolName: string) => ({
  toolResults: [{
    toolName,
    details: { status: "ready_for_approval", readiness: { ready: true }, nextAction: { mode: "stop" } },
  }],
}) as unknown as ShouldStopAfterTurnContext;

test("a tool that brought the resume to the standard ends the turn", () => {
  for (const name of ["apply_resume_content", "confirm_no_resume_material", "create_resume_workspace"]) {
    assert.equal(hasAuthoritativeResumeCompletion(turnWith(name)), true, name);
  }
});

test("reading a finished resume does not end the turn before the change the user asked for", () => {
  assert.equal(hasAuthoritativeResumeCompletion(turnWith("get_resume_workspace")), false);
});
