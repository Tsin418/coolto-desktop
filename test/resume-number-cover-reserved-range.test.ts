import assert from "node:assert/strict";
import test from "node:test";

import { allEvidenceCandidates } from "../src/resume/quality/evidence-candidates.js";
import { STANDARD_RESUME_TEMPLATE_SNAPSHOT } from "../src/resume/template-contract.js";
import { validateAgentItemBullets } from "../src/resume/workspace/agent-item-validation.js";
import { buildResumeSkeleton } from "../src/resume/workspace/candidate-skeleton.js";
import type { ResumeWorkspace } from "../src/resume/workspace/types.js";
import { createWorkspaceSnapshotBuilder } from "./support/resume-workspace-fixture.js";

const WORK = "使用 Python 清洗运营数据产品。为 3 个团队建立周度报表。为 3 个部门设计异常检查规则。";

async function workItemSetup() {
  const snapshot = await createWorkspaceSnapshotBuilder({ workContent: WORK }).build({
    jdId: "jd-1", experienceIds: ["edu-1", "work-1"],
    template: STANDARD_RESUME_TEMPLATE_SNAPSHOT,
  });
  const structure = buildResumeSkeleton(snapshot, ["edu-1", "work-1"], "zh-CN");
  const item = structure.sections.flatMap((section) => section.items)
    .find((candidate) => candidate.id === "item-work-1")!;
  const evidence = (fragment: string) => allEvidenceCandidates(snapshot).find((candidate) =>
    candidate.experienceId === "work-1" && candidate.sourceQuote.includes(fragment))!;
  const source = {
    sourceSnapshot: snapshot, structure, bindings: [], bulletProvenance: [],
    supplementalEvidence: [],
  } as unknown as ResumeWorkspace;
  return { item, evidence, source };
}

test("number auto-cover skips a sentence already reserved by another bullet", async () => {
  const { item, evidence, source } = await workItemSetup();
  const result = validateAgentItemBullets({
    source, item,
    bullets: [
      { text: "为 3 个团队建立周度报表", origin: "grounded",
        evidenceIds: [evidence("团队").evidenceId] },
      // Cites only the Python sentence; the "3" is free in the 部门 sentence.
      { text: "使用 Python 清洗 3 个部门的运营数据", origin: "grounded",
        evidenceIds: [evidence("Python").evidenceId] },
    ],
    bindings: [], provenance: [], retainedIds: new Set(), retainedTexts: [],
  });

  assert.deepEqual(result.errors.map((error) => error.message), []);
  assert.deepEqual(result.built[1]?.provenance.evidenceIds, [
    evidence("Python").evidenceId, evidence("部门").evidenceId,
  ]);
});

test("number auto-cover still reports reuse when every covering sentence is reserved", async () => {
  const { item, evidence, source } = await workItemSetup();
  const result = validateAgentItemBullets({
    source, item,
    bullets: [
      { text: "为 3 个团队建立周度报表", origin: "grounded",
        evidenceIds: [evidence("团队").evidenceId] },
      { text: "为 3 个部门设计异常检查规则", origin: "grounded",
        evidenceIds: [evidence("部门").evidenceId] },
      { text: "使用 Python 清洗 3 类运营数据", origin: "grounded",
        evidenceIds: [evidence("Python").evidenceId] },
    ],
    bindings: [], provenance: [], retainedIds: new Set(), retainedTexts: [],
  });

  assert.deepEqual(result.errors.map((error) => [error.bulletIndex, error.code]), [
    [2, "duplicate_source_range"],
  ]);
});
