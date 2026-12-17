import assert from "node:assert/strict";
import test from "node:test";

import { createExperienceImportApprovalDraft } from "../src/import/approval-draft.js";
import { ExperienceImportProposalStore } from "../src/import/proposal-store.js";

test("import approval copy says the write stays local", () => {
  const proposal = new ExperienceImportProposalStore()
    .create("text", [{ category: "project", title: "A", content: "a" }], []);
  const { description } = createExperienceImportApprovalDraft(proposal);
  assert.match(description, /本机经历库/u);
  assert.doesNotMatch(description, /上传云端|同步队列自动上传/u);
});
