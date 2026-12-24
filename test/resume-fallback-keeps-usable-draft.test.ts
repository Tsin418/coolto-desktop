import assert from "node:assert/strict";
import test from "node:test";

import { guardStopHandled, tailoredResumeFallbackDecision } from
  "../src/resume/strategy/tailored-fallback.js";
import { createReadySaveFixture } from "./support/resume-save-fixture.js";

async function stopped(code: "bullet_tail_too_short" | "page_overflow") {
  const workspace = structuredClone((await createReadySaveFixture()).ready);
  workspace.compileResult.qualified = false;
  workspace.compileResult.violations = [{ code, message: code }];
  return workspace;
}

// A full page whose only fault was short last lines was called a failure, and the user was asked to
// take the general resume or to give up.
test("a draft that can be used is handed over, not answered with a choice", async () => {
  const workspace = await stopped("bullet_tail_too_short");
  assert.equal(tailoredResumeFallbackDecision(workspace, "maximum_turns"), undefined);
  assert.equal(guardStopHandled(workspace, "maximum_turns"), true, "and it is not shown as a failed run");
  assert.equal(guardStopHandled(workspace, undefined), false, "a lost connection still is");
});

test("a draft that cannot be used still offers the way on", async () => {
  const workspace = await stopped("page_overflow");
  assert.equal(tailoredResumeFallbackDecision(workspace, "maximum_turns")?.mode, "choose_resume_strategy");
  assert.equal(guardStopHandled(workspace, "maximum_turns"), true);
});
