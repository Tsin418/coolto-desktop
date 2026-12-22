import assert from "node:assert/strict";
import test from "node:test";

import type { ExperienceDetail } from "../src/api/types.js";
import type * as FormModule from "../src/desktop/renderer/src/experiences/experience-form.js";
import type * as ProposalView from "../src/desktop/renderer/src/experiences/experience-proposal-view.js";
import type { ExperienceWriteProposal } from "../src/experience/maintenance-types.js";

const load = async <T>(path: string): Promise<T> => await import(path) as T;
const form = await load<typeof FormModule>("../src/desktop/renderer/src/experiences/experience-form.js");
const view = await load<typeof ProposalView>("../src/desktop/renderer/src/experiences/experience-proposal-view.js");

const MARKER = `【材料指纹：${"a".repeat(64)}】`;

function loaded(content: string): ExperienceDetail {
  return {
    id: "exp-1", category: "work", title: "后端工程师", organization: null, role: null, location: null,
    startDate: null, endDate: null, tags: [], status: "active", currentRevisionId: "rev-1",
    currentRevision: { id: "rev-1", content }, revisions: [], resumeSectionKey: null, resumeSectionLabel: null,
    createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
  } as unknown as ExperienceDetail;
}

test("the form shows the text without the app's own markers and saves them back", () => {
  const experience = loaded(`负责支付网关。\n\n${MARKER}`);
  const draft = form.draftFromExperience(experience);
  assert.equal(draft.content, "负责支付网关。");

  assert.equal(form.toExperienceEditChanges(experience, draft).content, undefined, "nothing was edited");
  const edited = { ...draft, content: "负责支付网关重构。" };
  assert.equal(form.toExperienceEditChanges(experience, edited).content, `负责支付网关重构。\n\n${MARKER}`);
});

test("markers alone are not a text: an emptied form is still reported as empty", () => {
  const draft = form.draftFromExperience(loaded(`负责支付网关。\n\n${MARKER}`));
  assert.ok(form.experienceFormErrors({ ...draft, content: "  " }).content);
});

test("the confirmation shows neither the markers nor a change that only concerns them", () => {
  const base = { category: "other", resumeSectionKey: "skills", title: "技能", tags: [], status: "active" };
  const proposal = (before: string | null, after: string) => ({
    id: "p", kind: before === null ? "create" : "update",
    current: before === null ? null : { ...base, content: before, revisionHash: "1" },
    next: { ...base, content: after, revisionHash: "2" },
  }) as unknown as ExperienceWriteProposal;

  const changed = view.changedExperienceFields(proposal("旧文字", `新文字\n\n${MARKER}`));
  assert.deepEqual(changed, [{ label: "经历正文", before: "旧文字", after: "新文字" }]);

  const created = view.changedExperienceFields(proposal(null, "Go、SQL"));
  assert.equal(created.find((field) => field.label === "类别")?.after, "专业技能");
});
