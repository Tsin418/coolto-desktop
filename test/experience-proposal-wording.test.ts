import assert from "node:assert/strict";
import test from "node:test";

import type * as ProposalView from "../src/desktop/renderer/src/experiences/experience-proposal-view.js";
import { knownTexts } from "../src/desktop/renderer/src/i18n/locale.js";

const path = "../src/desktop/renderer/src/experiences/experience-proposal-view.js";
const { experienceProposalConfirm } = await import(path) as typeof ProposalView;

// Deleting an experience was confirmed with "确认并保存".
test("the button says what it does", () => {
  const labels = (["create", "update", "archive", "restore", "restore_revision", "delete"] as const)
    .map(experienceProposalConfirm);
  assert.deepEqual(labels, ["确认并保存", "确认并保存", "确认归档", "确认恢复", "确认恢复", "确认删除"]);
  assert.deepEqual(labels.filter((label) => !knownTexts()[label]), []);
});
