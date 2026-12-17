import assert from "node:assert/strict";
import test from "node:test";

import type { ApprovalDraft } from "../src/approvals/types.js";
import { createExperienceImportApprovalDraft } from "../src/import/approval-draft.js";
import { ExperienceImportProposalStore } from "../src/import/proposal-store.js";

/** What the approval card pre-ticks: every item without a warning plus default profile fields. */
function cardDefaults(draft: ApprovalDraft) {
  return {
    candidateIds: (draft.preview.items ?? [])
      .filter((item) => item.id && !item.warning).map((item) => item.id!),
    profileFields: (draft.preview.profileFields ?? [])
      .filter((field) => field.selectedByDefault).map((field) => field.field),
  };
}

function createProposal(store: ExperienceImportProposalStore) {
  return store.create("text", [
    { category: "project", title: "Ok", content: "a" },
    { category: "project", title: "Flaky", content: "b" },
    { category: "project", title: "Declined", content: "c" },
    { category: "project", title: "Duplicate", content: "d" },
  ], [{ candidateIndex: 3, existing: { id: "exp-old", title: "Duplicate" } }], undefined, [
    { field: "fullName", currentValue: null, proposedValue: "张三", selectedByDefault: true, confidence: "high" },
    { field: "phone", currentValue: null, proposedValue: "13800000000", selectedByDefault: true, confidence: "high" },
  ]);
}

test("retry card after a partial failure pre-ticks only items chosen but not written", () => {
  const store = new ExperienceImportProposalStore();
  const proposal = createProposal(store);
  assert.deepEqual(cardDefaults(createExperienceImportApprovalDraft(proposal)), {
    candidateIds: ["candidate-1", "candidate-2", "candidate-3"],
    profileFields: ["fullName", "phone"],
  });

  // Round one: the user unticks "Declined" and the phone field; "Flaky" then fails to write.
  store.recordAcceptedSelection(proposal.id, new Set(["candidate-1", "candidate-2"]), ["fullName"]);
  store.markProfileFieldsApplied(proposal.id, ["fullName"]);
  store.markSaved(proposal.id, "candidate-1", "exp-ok");

  const retry = createExperienceImportApprovalDraft(store.get(proposal.id));
  assert.deepEqual(cardDefaults(retry), { candidateIds: ["candidate-2"], profileFields: [] });
  assert.equal(retry.title, "导入个人资料与 1 条经历");
  assert.equal(retry.preview.summary.find((entry) => entry.label === "待写入")?.value, "1 条");
  assert.equal(
    retry.preview.items?.some((item) => item.id === "candidate-3"), false,
    "a declined candidate is not offered again",
  );
  assert.deepEqual(
    retry.preview.profileFields?.map((field) => [field.field, field.selectedByDefault]),
    [["phone", false]],
    "a declined profile field may be listed, but unticked",
  );
});

test("a candidate no longer chosen is never offered ticked by the draft", () => {
  const store = new ExperienceImportProposalStore();
  const proposal = createProposal(store);
  proposal.candidates[2]!.selected = false;
  const draft = createExperienceImportApprovalDraft(proposal);
  assert.equal(cardDefaults(draft).candidateIds.includes("candidate-3"), false);
  assert.equal(draft.preview.summary.find((entry) => entry.label === "待写入")?.value, "2 条");
});

test("a selection without declines keeps every unwritten item ticked for retry", () => {
  const store = new ExperienceImportProposalStore();
  const proposal = createProposal(store);
  store.recordAcceptedSelection(proposal.id, ["candidate-1", "candidate-2", "candidate-3"], ["fullName", "phone"]);
  store.markProfileFieldsApplied(proposal.id, ["fullName", "phone"]);
  const retry = createExperienceImportApprovalDraft(store.get(proposal.id));
  assert.deepEqual(cardDefaults(retry), {
    candidateIds: ["candidate-1", "candidate-2", "candidate-3"], profileFields: [],
  });
  assert.equal(
    retry.preview.items?.find((item) => item.id === "candidate-4")?.warning?.startsWith("默认跳过"), true,
    "duplicates stay listed as skipped",
  );
});
