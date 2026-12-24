import assert from "node:assert/strict";
import test from "node:test";

import type { ApplicationCreateInput, ApplyResumeChoice } from "../src/desktop/shared/types.js";

// Renderer modules; the variables keep them out of the Node program of the type check.
const waysModule = "../src/desktop/renderer/src/apply/apply-ways.js";
const homeModule = "../src/desktop/renderer/src/app/empty-state-suggestions.js";
const { withChosenResume } = (await import(waysModule)) as {
  withChosenResume(initial: Partial<ApplicationCreateInput>, chosen: ApplyResumeChoice | null): Partial<ApplicationCreateInput>;
};
const { STAGE_SUGGESTIONS } = (await import(homeModule)) as {
  STAGE_SUGGESTIONS: Record<string, Array<{ action?: string; primary?: boolean }>>;
};

test("the first thing offered for a resume takes one upload for both the file and the experiences", () => {
  const primary = STAGE_SUGGESTIONS.experience_intake!.filter((item) => item.primary).map((item) => item.action);
  assert.deepEqual(primary, ["importExperience"]);
});

test("a record started in the browser carries the resume chosen for that job", () => {
  const initial = { jdId: "jd", resumeId: "written-for-it", companyName: "Acme" };
  assert.deepEqual(withChosenResume(initial, { kind: "file", id: "original" }), { jdId: "jd", resumeFileId: "original", companyName: "Acme" });
  assert.deepEqual(withChosenResume(initial, { kind: "library", id: "other" }), { jdId: "jd", resumeId: "other", companyName: "Acme" });
  assert.deepEqual(withChosenResume(initial, null), initial);
});
