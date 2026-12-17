import assert from "node:assert/strict";
import test from "node:test";

import { allEvidenceCandidates } from "../src/resume/quality/evidence-candidates.js";
import { STANDARD_RESUME_TEMPLATE_SNAPSHOT } from "../src/resume/template-contract.js";
import type { ResumeStructure } from "../src/resume/types.js";
import { applyAgentResumeContent } from "../src/resume/workspace/agent-content-applier.js";
import { buildResumeSkeleton } from "../src/resume/workspace/candidate-skeleton.js";
import { lineExpansionTargets } from "../src/resume/workspace/line-expansion-targets.js";
import { selectLineRewrites } from "../src/resume/workspace/line-rewrite-selector.js";
import type { ResumeWorkspace } from "../src/resume/workspace/types.js";
import { resumeUsageNextAction } from "../src/resume/workspace/usage-next-action.js";
import { ResumeWorkspaceStore } from "../src/resume/workspace/workspace-store.js";
import {
  createWorkspaceSnapshotBuilder,
  FixtureResumeCompiler,
} from "./support/resume-workspace-fixture.js";

const BULLET = "使用 Python 清洗运营数据产品";
const GROWN = "使用 Python 清洗运营数据产品，并按周增加一行校验";

/** One page at 93% (above 92%, below the 95% first-draft target). */
class BandCompiler extends FixtureResumeCompiler {
  public override async compile(structure: ResumeStructure) {
    const base = await super.compile(structure);
    const extraLines = base.bullets.reduce((sum, bullet) => sum + bullet.lineCount - 2, 0);
    const usedHeightPx = 930 + extraLines * 20;
    return {
      ...base, qualified: false, violations: [], pageCount: 1, overflowPx: 0,
      usedHeightPx, usageRatio: usedHeightPx / 1000,
      bullets: base.bullets.map((bullet) => ({ ...bullet, passed: true, lastLineRatio: 0.8 })),
    };
  }
}

async function writtenWorkspace(reused: boolean) {
  const snapshot = await createWorkspaceSnapshotBuilder().build({
    jdId: "jd-1", experienceIds: ["edu-1", "work-1"],
    template: STANDARD_RESUME_TEMPLATE_SNAPSHOT,
  });
  const structure = buildResumeSkeleton(snapshot, ["edu-1", "work-1"], "zh-CN");
  const compiler = new BandCompiler();
  const compileResult = await compiler.compile(structure);
  const workspace = {
    candidateId: "line-lock", revision: 1, patchCount: 1, contentApplyCount: 0,
    status: "writing", sourceSnapshot: snapshot, structure, bindings: [],
    bulletProvenance: [], compileResult, compileObservedRevision: 1,
    bestSnapshot: { revision: 1, structure, bindings: [], compileResult },
    qualityReviewStarted: false, repairRound: 0, repairHistory: [],
    itemTiers: { "item-work-1": "main" }, supplementalEvidence: [],
    ...(reused ? { reuseBase: { kind: "local", resumeId: "r", sourceJdId: "jd-old",
      contentHash: "h", retainedBulletCount: 0, droppedBulletCount: 0 } } : {}),
  } as unknown as ResumeWorkspace;
  const store = new ResumeWorkspaceStore();
  store.create(workspace);
  const evidence = allEvidenceCandidates(snapshot).find((candidate) =>
    candidate.experienceId === "work-1" && candidate.sourceQuote.includes("Python"))!;
  const applied = await applyAgentResumeContent({
    workspace, compiler, store,
    items: [{ itemId: "item-work-1", bullets: [{
      bulletId: "b1", text: BULLET, origin: "grounded",
      evidenceIds: [evidence.evidenceId], plannedLines: 3,
    }] }],
  });
  assert.deepEqual(applied.operation.appliedItemIds, ["item-work-1"]);
  assert.equal(applied.workspace.compileResult.usageRatio, 0.93);
  return { workspace: applied.workspace, compiler };
}

test("first generation below the 95% target keeps planned bullet lines growable", async () => {
  const { workspace, compiler } = await writtenWorkspace(false);
  assert.equal(workspace.bulletLinePlans?.b1?.lockedLines, undefined);
  assert.equal(resumeUsageNextAction(workspace)?.requiredInput, "lineExpansions");
  const target = lineExpansionTargets(workspace).find((entry) => entry.bulletId === "b1");
  assert.equal(target?.remainingPlannedLines, 1);

  const selected = await selectLineRewrites(workspace, [
    { bulletId: "b1", revisedText: GROWN },
  ], compiler, { goal: "page_fill" });
  assert.deepEqual(selected.updates, [{ bulletId: "b1", text: GROWN }]);
});

test("the reuse path still locks measured lines at the 92% minimum", async () => {
  const { workspace } = await writtenWorkspace(true);
  assert.deepEqual(workspace.bulletLinePlans?.b1, { plannedLines: 3, lockedLines: 2 });
});

test("expansion targets never offer growth beyond an existing line lock", async () => {
  const { workspace } = await writtenWorkspace(false);
  const locked = {
    ...workspace,
    bulletLinePlans: { b1: { plannedLines: 3, lockedLines: 2 } },
  } as ResumeWorkspace;
  assert.equal(lineExpansionTargets(locked).some((entry) => entry.bulletId === "b1"), false);
});
