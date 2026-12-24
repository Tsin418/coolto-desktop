import { randomUUID } from "node:crypto";

import type { LocalResumeDraft } from "../draft/types.js";
import { sha256, stableStringify } from "../stable-snapshot.js";
import { ResumePdfExportError } from "./errors.js";
import { resumePdfFilename } from "./filename.js";
import type { ResumePdfExportApprovalPayload } from "./types.js";
import {
  assertShortfallsConfirmed,
  belowStandardShortfalls,
  type ResumeShortfallCode,
} from "../workspace/below-standard-delivery.js";
import { resumeGenerationReadiness } from "../workspace/generation-readiness.js";

export interface ResumeDraftPdfExportInput {
  draft: LocalResumeDraft;
  expectedRevision: number;
  confirmedShortfalls?: readonly ResumeShortfallCode[];
}

/**
 * Builds the immutable PDF export payload for the current preview. Re-reads the same draft on
 * the main side and rejects stale revisions, unmerged AI changes and versions that fail any
 * compile/quality gate, except layout shortfalls the user confirmed for this revision.
 */
export function buildDraftPdfExportPayload(
  input: ResumeDraftPdfExportInput,
): ResumePdfExportApprovalPayload {
  const { draft, expectedRevision } = input;
  const workspace = draft.workspace;
  if (workspace.revision !== expectedRevision) {
    throw new ResumePdfExportError(
      "stale_candidate_revision",
      `简历已变化到修订 ${workspace.revision}，请重新打开预览后再导出。`,
    );
  }
  if (draft.pendingChange) {
    throw new ResumePdfExportError(
      "draft_has_pending_change",
      "存在未合并的 AI 修改，请先接受或拒绝后再导出。",
    );
  }
  const shortfalls = belowStandardShortfalls(workspace);
  if (!shortfalls && !isExportableWorkspace(workspace)) {
    const blockers = resumeGenerationReadiness(workspace).blockers;
    throw new ResumePdfExportError(
      "candidate_not_exportable",
      `当前简历尚不能导出：${blockers.map((item) => item.message).join("；")}`,
    );
  }
  assertShortfallsConfirmed(shortfalls, input.confirmedShortfalls);
  const structure = structuredClone(workspace.structure);
  return {
    proposalId: `resume-pdf-${randomUUID()}`,
    source: "candidate",
    title: draft.title,
    candidateId: workspace.candidateId,
    candidateRevision: workspace.revision,
    suggestedFilename: resumePdfFilename(draft.title, structure.contact?.name),
    structureHash: sha256(stableStringify(structure)),
    structure,
    compileResult: structuredClone(workspace.compileResult),
  };
}

export function isExportableWorkspace(
  workspace: LocalResumeDraft["workspace"],
): boolean {
  return resumeGenerationReadiness(workspace).ready;
}
