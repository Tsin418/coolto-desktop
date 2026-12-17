import assert from "node:assert/strict";
import test from "node:test";

import { STANDARD_RESUME_TEMPLATE_SNAPSHOT } from "../src/resume/template-contract.js";
import type { ResumeCandidateLanguage } from "../src/resume/workspace/types.js";
import { buildResumeSkeleton } from "../src/resume/workspace/candidate-skeleton.js";
import { createWorkspaceSnapshotBuilder } from "./support/resume-workspace-fixture.js";

async function syntheticSkillsTitle(language: ResumeCandidateLanguage) {
  const snapshot = await createWorkspaceSnapshotBuilder().build({
    jdId: "jd-1", experienceIds: ["edu-1", "work-1"],
    template: STANDARD_RESUME_TEMPLATE_SNAPSHOT,
  });
  const structure = buildResumeSkeleton(snapshot, ["edu-1", "work-1"], language);
  return structure.sections.find((section) => section.type === "skills")
    ?.items.find((item) => item.id === "item-skills-synthetic")?.title;
}

test("an en-US synthetic skills item uses an English title and punctuation", async () => {
  assert.equal(await syntheticSkillsTitle("en-US"), "Skills: 数据分析, Python");
});

test("a zh-CN synthetic skills item keeps the Chinese title", async () => {
  assert.equal(await syntheticSkillsTitle("zh-CN"), "专业技能：数据分析、Python");
});
