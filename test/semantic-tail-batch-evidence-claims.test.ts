import assert from "node:assert/strict";
import test from "node:test";

import type { ResumeCompileResult } from "../src/resume/compiler-types.js";
import type { ResumeStructure } from "../src/resume/types.js";
import { applyAgentResumeContent } from "../src/resume/workspace/agent-content-applier.js";
import type { ResumeCompiler } from "../src/resume/workspace/compiler-port.js";
import { processSemanticTailRewriteBatch } from
  "../src/resume/workspace/semantic-tail-rewrite-processor.js";
import { tailGrowthFingerprint } from "../src/resume/workspace/tail-repair-state.js";
import type { ResumeWorkspace } from "../src/resume/workspace/types.js";
import { ResumeWorkspaceStore } from "../src/resume/workspace/workspace-store.js";
import { resolveResumeContentChanges } from
  "../src/tools/agent-orchestrated/content-change-resolver.js";

const A = "分析数字资产平台运营流程并梳理客户转化节点";
const B = "比较同业平台的产品范围并形成竞品矩阵";
const A_NEW = "梳理数字资产平台客户路径，分析运营流程关键节点并输出周度跟踪表";
const B_NEW = "依据周度跟踪表比较同业平台产品范围，形成竞品矩阵与差异清单";
const B_ALT = "比较同业平台产品范围，形成竞品矩阵与差异清单";

/**
 * Only the two current texts have short tails; every rewrite passes, and
 * B_ALT's tail is further from the ideal so the selector prefers B_NEW.
 */
class ShortTailCompiler implements ResumeCompiler {
  async compile(structure: ResumeStructure): Promise<ResumeCompileResult> {
    const bullets = structure.sections.flatMap((s) => s.items.flatMap((i) => i.bullets))
      .map((bullet) => {
        const ratio = bullet.text === A || bullet.text === B ? 0.3
          : bullet.text === B_ALT ? 0.7 : 0.74;
        return {
          bulletId: bullet.id, lineCount: 2, lastLineWidthPx: ratio * 600,
          availableLineWidthPx: 600, lastLineRatio: ratio, fontSizePx: 13, ceuPx: 10,
          noWrapTextWidthPx: [...bullet.text].length * 10,
          noWrapTextCjk: [...bullet.text].length,
          tailPolicyVersion: "resume-tail-v2" as const, passed: ratio >= 2 / 3,
        };
      });
    return {
      templateId: "resume-standard", profileVersion: "t", profileHash: "t",
      qualified: bullets.every((b) => b.passed), fontsReady: true,
      loadedFontFamilies: ["SimSun"], observedAt: "2026-08-26T00:00:00.000Z",
      viewport: { widthPx: 900, heightPx: 800, devicePixelRatio: 1 },
      pageCount: 1, overflowPx: 0, usedHeightPx: 940, availableHeightPx: 1000,
      bodyLineHeightPx: 20, bodyFontSizePx: 13, usageRatio: 0.94,
      effectiveTargetBand: { minimum: 0.92, target: 0.95, maximum: 1 },
      bullets,
      violations: bullets.filter((b) => !b.passed).map((b) => ({
        code: "bullet_tail_too_short" as const, message: "short", bulletId: b.bulletId,
      })),
    };
  }
}

async function tailWorkspace(compiler: ResumeCompiler) {
  const structure = {
    language: "zh-CN", tail_policy_version: "resume-tail-v2",
    sections: [{ id: "work", type: "experience", heading: "工作经历", items: [{
      id: "item-1", source_experience_id: "exp-1", title: "研究实习生",
      organization: "Example", role: "Intern",
      bullets: [
        { id: "a", text: A, matched_jd_requirement_ids: [], source_fact_ids: ["e-a"] },
        { id: "b", text: B, matched_jd_requirement_ids: [], source_fact_ids: ["e-b"] },
      ],
    }] }],
  } as unknown as ResumeStructure;
  const compileResult = await compiler.compile(structure);
  const evidence = (evidenceId: string, text: string, at: number) => ({
    evidenceId, experienceId: "exp-1", text, sourceMessageTimestamp: at,
    createdAt: "2026-08-26T00:00:00.000Z",
  });
  const workspace = {
    candidateId: "w", revision: 1, patchCount: 1, status: "needs_revision",
    sourceSnapshot: { jd: { requirements: [] }, experiences: [] },
    structure, bindings: [], compileResult, compileObservedRevision: 1,
    bestSnapshot: { revision: 1, structure, bindings: [], compileResult },
    qualityReviewStarted: false, repairRound: 0, repairHistory: [], maxBulletLines: 3,
    itemTiers: { "item-1": "main" },
    reuseBase: { kind: "local", resumeId: "r", sourceJdId: "jd-old", contentHash: "h",
      retainedBulletCount: 2, droppedBulletCount: 0 },
    bulletLinePlans: { a: { plannedLines: 2, lockedLines: 2 }, b: { plannedLines: 2, lockedLines: 2 } },
    bulletProvenance: ["a", "b"].map((bulletId) => ({
      bulletId, itemId: "item-1", origin: "grounded", evidenceIds: [`e-${bulletId}`],
      requirementIds: [], confirmation: "not_required",
    })),
    supplementalEvidence: [
      evidence("e-a", "分析数字资产平台运营流程，梳理客户转化关键节点", 1),
      evidence("e-b", "比较同业平台产品范围并形成竞品矩阵与差异清单", 2),
      evidence("e-new", "输出周度跟踪表", 3),
    ],
  } as unknown as ResumeWorkspace;
  const store = new ResumeWorkspaceStore();
  store.create(workspace);
  return { workspace, store };
}

const expand = (revisedText: string, additionalEvidenceIds?: string[]) => ({
  strategy: "expand" as const, revisedText,
  ...(additionalEvidenceIds ? { additionalEvidenceIds } : {}),
});

test("new evidence claimed by two tail targets in one batch goes to one target only", async () => {
  const compiler = new ShortTailCompiler();
  const { workspace, store } = await tailWorkspace(compiler);
  const processed = await processSemanticTailRewriteBatch(workspace, [
    { bulletId: "a", candidates: [expand(A_NEW, ["e-new"])] },
    { bulletId: "b", candidates: [expand(B_NEW, ["e-new"])] },
  ], compiler);

  assert.deepEqual(processed.updates.map((update) => update.bulletId), ["a"]);
  const rejectedB = processed.feedback.find((entry) => entry.bulletId === "b");
  assert.equal(rejectedB?.status, "rejected");
  assert.match(rejectedB?.reason ?? "", /e-new/u);
  assert.equal(processed.progress.byBulletId.b?.reflowAttempts, 1);
  assert.ok(processed.progress.byBulletId.b?.rejectedReflowFingerprints
    ?.includes(tailGrowthFingerprint(B_NEW)));

  const applied = await applyAgentResumeContent({
    workspace, store, compiler, tailRepairProgress: processed.progress,
    items: resolveResumeContentChanges(workspace, { bulletUpdates: processed.updates }),
  });
  assert.deepEqual(applied.operation.rejectedItems, []);
  assert.equal(applied.workspace.revision, 2);
  assert.equal(applied.workspace.tailRepairProgress?.byBulletId.b?.reflowAttempts, 1);
});

test("a target that loses shared evidence falls back to its other valid candidate", async () => {
  const compiler = new ShortTailCompiler();
  const { workspace } = await tailWorkspace(compiler);
  const processed = await processSemanticTailRewriteBatch(workspace, [
    { bulletId: "a", candidates: [expand(A_NEW, ["e-new"])] },
    { bulletId: "b", candidates: [expand(B_NEW, ["e-new"]), expand(B_ALT)] },
  ], compiler);

  assert.deepEqual(processed.updates.map((update) => [update.bulletId, update.text]), [
    ["a", A_NEW], ["b", B_ALT],
  ]);
  assert.deepEqual(processed.updates.find((update) => update.bulletId === "b")
    ?.evidenceIds, ["e-b"]);
});

test("tail rewrites lost by a rejected formal write count as attempts and converge", async () => {
  const compiler = new ShortTailCompiler();
  const { workspace, store } = await tailWorkspace(compiler);
  const processed = await processSemanticTailRewriteBatch(workspace, [
    { bulletId: "a", candidates: [expand(A_NEW, ["e-new"])] },
  ], compiler);
  assert.equal(processed.progress.byBulletId.a?.reflowAttempts ?? 0, 0);
  // The write receives a second update reusing e-new, so the item is rejected.
  const items = resolveResumeContentChanges(workspace, { bulletUpdates: [
    ...processed.updates, { bulletId: "b", text: B_NEW, evidenceIds: ["e-b", "e-new"] },
  ] });
  const first = await applyAgentResumeContent({
    workspace, store, compiler, items, tailRepairProgress: processed.progress,
  });
  assert.deepEqual(first.operation.appliedItemIds, []);
  assert.equal(first.workspace.revision, 1);
  const progressA = first.workspace.tailRepairProgress?.byBulletId.a;
  assert.equal(progressA?.reflowAttempts, 1);
  assert.ok(progressA?.rejectedReflowFingerprints?.includes(tailGrowthFingerprint(A_NEW)));

  const resubmitted = await processSemanticTailRewriteBatch(first.workspace, [
    { bulletId: "a", candidates: [expand(A_NEW, ["e-new"])] },
  ], compiler);
  assert.deepEqual(resubmitted.updates, []);
  assert.match(resubmitted.writeRejectedReason ?? "", /此前已经被拒绝/u);

  const second = await applyAgentResumeContent({
    workspace: first.workspace, store, compiler, items,
    tailRepairProgress: first.workspace.tailRepairProgress!,
  });
  assert.equal(second.workspace.tailRepairProgress?.stalled, true);
  assert.equal(second.workspace.status, "needs_user_decision");
});
