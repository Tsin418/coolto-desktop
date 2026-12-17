import assert from "node:assert/strict";
import test from "node:test";

import { STANDARD_RESUME_TEMPLATE_SNAPSHOT } from "../src/resume/template-contract.js";
import { buildResumeSkeleton } from "../src/resume/workspace/candidate-skeleton.js";
import { unusedGroundedEvidenceCount } from "../src/resume/workspace/first-generation-policy.js";
import { groundedAdditionTargets } from "../src/resume/workspace/grounded-addition-targets.js";
import type { ResumeWorkspace } from "../src/resume/workspace/types.js";
import {
  createWorkspaceSnapshotBuilder,
  FixtureResumeCompiler,
} from "./support/resume-workspace-fixture.js";

/**
 * The education tag does not occur in its own content, so the synthetic
 * skills item borrows the main work experience as its source id.
 */
async function workspaceWithSkillsKeyedToWork(withWorkUnits: boolean) {
  const snapshot = await createWorkspaceSnapshotBuilder({
    educationContent: "主修信息系统。",
  }).build({
    jdId: "jd-1", experienceIds: ["edu-1", "work-1"],
    template: STANDARD_RESUME_TEMPLATE_SNAPSHOT,
  });
  const structure = buildResumeSkeleton(snapshot, ["edu-1", "work-1"], "zh-CN");
  const skills = structure.sections.flatMap((section) => section.items)
    .find((item) => item.id === "item-skills-synthetic")!;
  assert.equal(skills.source_experience_id, "work-1");
  const work = snapshot.experiences.find((experience) => experience.id === "work-1")!;
  return {
    candidateId: "c", revision: 1, patchCount: 1, status: "writing",
    sourceSnapshot: snapshot, structure, bindings: [], bulletProvenance: [],
    compileResult: await new FixtureResumeCompiler().compile(structure),
    itemTiers: { "item-work-1": "main" }, supplementalEvidence: [],
    ...(withWorkUnits ? {
      workUnitMap: {
        version: "work-units-v1", sourceFingerprint: snapshot.sourceFingerprint,
        status: "ready",
        units: [{
          workUnitId: "wu-report", itemId: "item-work-1",
          sourceExperienceId: "work-1", label: "报表", kind: "project",
          evidenceIds: [`work-1:0:${work.content.indexOf("。") + 1}`],
        }],
      },
    } : {}),
  } as unknown as ResumeWorkspace;
}

test("unused work evidence targets the work item, not the synthetic skills item", async () => {
  const workspace = await workspaceWithSkillsKeyedToWork(false);
  const targets = groundedAdditionTargets(workspace, 100);
  const workTargets = targets.filter((target) =>
    target.evidenceIds.every((id) => id.startsWith("work-1:"))
  );

  assert.ok(workTargets.length > 0);
  assert.equal(targets.some((target) => target.itemId === "item-skills-synthetic"), false);
  assert.deepEqual([...new Set(workTargets.map((target) => target.itemId))], ["item-work-1"]);
  assert.equal(unusedGroundedEvidenceCount(workspace), workTargets.length);
});

test("a ready WorkUnit is offered for its own itemId", async () => {
  const workspace = await workspaceWithSkillsKeyedToWork(true);
  const targets = groundedAdditionTargets(workspace, 100);

  assert.deepEqual(targets.map((target) => [target.itemId, target.workUnitId]), [
    ["item-work-1", "wu-report"],
  ]);
  assert.equal(unusedGroundedEvidenceCount(workspace), 1);
});

test("a WorkUnit whose item was removed from the draft is not offered", async () => {
  const workspace = await workspaceWithSkillsKeyedToWork(true);
  for (const section of workspace.structure.sections) {
    section.items = section.items.filter((item) => item.id !== "item-work-1");
  }

  assert.deepEqual(groundedAdditionTargets(workspace, 100), []);
});
