import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { resumeDraftProgressLabel } from
  "../src/desktop/renderer/src/resume-workspace/resume-draft-status.js";

test("draft status distinguishes incomplete, material, and ready states", () => {
  assert.equal(resumeDraftProgressLabel({
    workspaceStatus: "needs_user_decision",
    generationReady: false,
  }), "等待补充材料");
  assert.equal(resumeDraftProgressLabel({
    workspaceStatus: "writing",
    generationReady: false,
  }), "生成未完成");
  assert.equal(resumeDraftProgressLabel({
    workspaceStatus: "ready_for_approval",
    generationReady: true,
  }), "");
});

test("draft cards, the resume panel and the list of resumes render the mechanical status", async () => {
  const [card, panel, list] = await Promise.all([
    source("../src/desktop/renderer/src/components/ResumeArtifactCard.vue"),
    source("../src/desktop/renderer/src/components/ArtifactPanel.vue"),
    source("../src/desktop/renderer/src/components/JobRepositoryAssetList.vue"),
  ]);
  for (const value of [card, panel, list]) {
    assert.match(value, /resumeDraftProgressLabel/u);
  }
});

function source(relative: string): Promise<string> {
  return readFile(new URL(relative, import.meta.url), "utf8");
}
