import assert from "node:assert/strict";
import test from "node:test";

import { EvidenceLedger } from "../src/resume/evidence-ledger.js";
import { allEvidenceCandidates } from "../src/resume/quality/evidence-candidates.js";
import type { ResumeSourceSnapshot } from "../src/resume/source-types.js";
import { STANDARD_RESUME_TEMPLATE_SNAPSHOT } from "../src/resume/template-contract.js";
import { validateAgentItemBullets } from "../src/resume/workspace/agent-item-validation.js";
import { buildResumeSkeleton } from "../src/resume/workspace/candidate-skeleton.js";
import { retainContentAcrossSourceExpansion } from "../src/resume/workspace/source-reselection.js";
import type { ResumeWorkspace } from "../src/resume/workspace/types.js";
import {
  createWorkspaceSnapshotBuilder,
  WORK_CONTENT,
} from "./support/resume-workspace-fixture.js";

const SKILL_BULLET = "skill-python";
const ALL_SOURCES = ["edu-1", "work-1", "tiny-work-1"];

async function snapshot(experienceIds: string[], workContent?: string) {
  return createWorkspaceSnapshotBuilder(workContent ? { workContent } : {}).build({
    jdId: "jd-1", experienceIds, template: STANDARD_RESUME_TEMPLATE_SNAPSHOT,
  });
}

/** A workspace whose synthetic skills item cites a work-1 sentence. */
function workspaceWithSkillCitingWork(before: ResumeSourceSnapshot): ResumeWorkspace {
  const order = before.experiences.map((experience) => experience.id)
    .filter((id) => ALL_SOURCES.includes(id));
  const structure = buildResumeSkeleton(before, order, "zh-CN");
  const skillItem = structure.sections.flatMap((section) => section.items)
    .find((item) => item.id === "item-skills-synthetic")!;
  assert.notEqual(skillItem.source_experience_id, "work-1");
  const work = allEvidenceCandidates(before).find((candidate) =>
    candidate.experienceId === "work-1" && candidate.sourceQuote.includes("Python"))!;
  const binding = {
    bulletId: SKILL_BULLET,
    sourceExperienceId: skillItem.source_experience_id!,
    bulletText: "熟练使用 Python 清洗运营数据",
    excerpts: [{
      experienceId: "work-1", revisionId: work.revisionId,
      revisionContentHash: work.revisionContentHash,
      sourceStart: work.sourceStart, sourceEnd: work.sourceEnd,
      sourceQuote: work.sourceQuote,
    }],
    matchedRequirementIds: [],
    sharedEvidence: true,
  };
  new EvidenceLedger(before).reserve(binding);
  skillItem.bullets.push({
    id: SKILL_BULLET, text: binding.bulletText,
    matched_jd_requirement_ids: [], source_fact_ids: [work.evidenceId],
  });
  return {
    sourceSnapshot: before,
    structure,
    bindings: [binding],
    bulletProvenance: [{
      bulletId: SKILL_BULLET, itemId: skillItem.id, origin: "grounded",
      evidenceIds: [work.evidenceId], requirementIds: [], confirmation: "not_required",
    }],
  } as unknown as ResumeWorkspace;
}

function retainedSkillIds(retained: ReturnType<typeof retainContentAcrossSourceExpansion>) {
  return retained.structure.sections.flatMap((section) => section.items)
    .flatMap((item) => item.bullets.map((bullet) => bullet.id));
}

function assertBindingsValid(
  retained: ReturnType<typeof retainContentAcrossSourceExpansion>,
  after: ResumeSourceSnapshot,
) {
  const ledger = new EvidenceLedger(after);
  for (const binding of retained.bindings) {
    assert.doesNotThrow(() => ledger.reserve(binding), `stale ${binding.bulletId}`);
  }
}

test("reselection drops a skills bullet citing an experience whose revision changed", async () => {
  const before = await snapshot(["edu-1", "work-1"]);
  const previous = workspaceWithSkillCitingWork(before);
  const after = await snapshot(["edu-1", "work-1"], `${WORK_CONTENT}补充了一个新的项目事实。`);
  const fresh = buildResumeSkeleton(after, ["edu-1", "work-1"], "zh-CN");
  const retained = retainContentAcrossSourceExpansion(fresh, previous, after);

  assert.equal(retainedSkillIds(retained).includes(SKILL_BULLET), false);
  assert.equal(retained.bulletProvenance.some((entry) => entry.bulletId === SKILL_BULLET), false);
  assertBindingsValid(retained, after);

  // With no stale binding left, a valid write to another item is accepted.
  const workItem = retained.structure.sections.flatMap((section) => section.items)
    .find((item) => item.id === "item-work-1")!;
  const report = allEvidenceCandidates(after).find((candidate) =>
    candidate.experienceId === "work-1" && candidate.sourceQuote.includes("周度报表"))!;
  const result = validateAgentItemBullets({
    source: { ...previous, sourceSnapshot: after, structure: retained.structure,
      bindings: retained.bindings, bulletProvenance: retained.bulletProvenance,
      supplementalEvidence: [] } as unknown as ResumeWorkspace,
    item: workItem,
    bullets: [{ text: "为 3 个团队建立周度报表并统一口径", origin: "grounded",
      evidenceIds: [report.evidenceId] }],
    bindings: retained.bindings,
    provenance: retained.bulletProvenance,
    retainedIds: new Set(),
    retainedTexts: [],
  });
  assert.deepEqual(result.errors.map((error) => error.message), []);
});

test("reselection drops a skills bullet citing an experience removed from the selection", async () => {
  const before = await snapshot(ALL_SOURCES);
  const previous = workspaceWithSkillCitingWork(before);
  const after = await snapshot(["edu-1", "tiny-work-1"]);
  const fresh = buildResumeSkeleton(after, ["edu-1", "tiny-work-1"], "zh-CN");
  const retained = retainContentAcrossSourceExpansion(fresh, previous, after);

  assert.equal(retainedSkillIds(retained).includes(SKILL_BULLET), false);
  assertBindingsValid(retained, after);
});

test("reselection keeps a skills bullet whose cited experiences are unchanged", async () => {
  const before = await snapshot(["edu-1", "work-1"]);
  const previous = workspaceWithSkillCitingWork(before);
  const after = await snapshot(["edu-1", "work-1"]);
  const fresh = buildResumeSkeleton(after, ["edu-1", "work-1"], "zh-CN");
  const retained = retainContentAcrossSourceExpansion(fresh, previous, after);

  assert.equal(retainedSkillIds(retained).includes(SKILL_BULLET), true);
  assert.deepEqual(retained.bindings.map((binding) => binding.bulletId), [SKILL_BULLET]);
  assertBindingsValid(retained, after);
});
