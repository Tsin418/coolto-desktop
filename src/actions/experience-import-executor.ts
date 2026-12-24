import type { ExperienceWriter } from "../api/types.js";
import type {
  ActionExecutionContext,
  ActionExecutor,
} from "../approvals/executor-registry.js";
import {
  createExperienceImportApprovalDraft,
  createExperienceImportApprovalPayload,
  type ExperienceImportApprovalPayload,
} from "../import/approval-draft.js";
import { ExperienceImportProposalStore } from "../import/proposal-store.js";
import type { DeliveryResumeFileStore } from "../delivery-resume-files/types.js";
import type { ExperienceImportResultDetails } from "../import/result-artifact.js";
import type { ExperienceImportProposal } from "../import/types.js";
import type { ProfileContactUpdate, ProfileProposalExecutor } from "../profile/types.js";
import { recordProductAction } from "../diagnostics/record-product-action.js";

type OriginalResumeWriter = Pick<DeliveryResumeFileStore, "importContent">;

export function createExperienceImportExecutor(
  writer: ExperienceWriter,
  proposalStore: ExperienceImportProposalStore,
  profiles?: ProfileProposalExecutor,
  originals?: OriginalResumeWriter,
): ActionExecutor {
  return {
    execute: async (context) => executeImport(context, writer, proposalStore, profiles, originals),
    reject: (context) => {
      proposalStore.clear(readPayload(context.payload).proposalId);
      recordProductAction("experience_import", "cancelled");
    },
  };
}

async function executeImport(
  context: ActionExecutionContext,
  writer: ExperienceWriter,
  proposalStore: ExperienceImportProposalStore,
  profiles: ProfileProposalExecutor | undefined,
  originals: OriginalResumeWriter | undefined,
) {
  const payload = readPayload(context.payload);
  const proposal = proposalStore.get(payload.proposalId);
  const selection = readSelection(
    context.decision?.type === "accept" ? context.decision.selection : undefined,
    proposal,
  );
  proposalStore.recordAcceptedSelection(payload.proposalId, selection.candidateIds, Object.keys(selection.profile ?? {}));
  const saved: Array<{ clientId: string; experienceId: string; title: string }> = [];
  const failed: Array<{ clientId: string; title: string; message: string }> = [];
  const original = await keepOriginal(proposal, proposalStore, originals);
  if (selection.profile && Object.keys(selection.profile).length) {
    if (!profiles) throw new Error("个人资料同步服务不可用");
    const profileProposal = await profiles.prepareImport(selection.profile, proposal.profileFields);
    await profiles.execute(profileProposal.id);
    // A retry after a partial failure must not re-apply (or re-check) written fields.
    proposalStore.markProfileFieldsApplied(proposal.id, Object.keys(selection.profile));
  }
  for (const item of proposal.candidates.filter((candidate) =>
    selection.candidateIds.has(candidate.candidate.clientId) && !candidate.savedExperienceId,
  )) {
    if (context.signal?.aborted) throw new Error("经历导入已取消");
    try {
      const { clientId, ...input } = item.candidate;
      const experience = await writer.createExperience(
        { ...input, revisionSource: "import", idempotencyKey: `${proposal.id}:${clientId}` },
        context.signal,
      );
      proposalStore.markSaved(proposal.id, clientId, experience.id);
      saved.push({ clientId, experienceId: experience.id, title: item.candidate.title });
    } catch (error: unknown) {
      failed.push({ clientId: item.candidate.clientId, title: item.candidate.title,
        message: error instanceof Error ? error.message : String(error) });
    }
  }
  if (!failed.length) proposalStore.clear(proposal.id);
  const details = {
    proposalId: proposal.id, sourceLabel: proposal.sourceLabel ?? null, saved, failed,
    skippedDuplicateCount: proposal.candidates.filter((item) => !item.selected && item.duplicateOf).length,
    ...(selection.profile ? { profileSaved: true } : {}),
    ...original,
    completedAt: new Date().toISOString(),
  };
  recordProductAction(
    "experience_import",
    failed.length && !saved.length ? "failure" : failed.length ? "cancelled" : "success",
    {
      savedCount: saved.length,
      failedCount: failed.length,
      skippedDuplicateCount: details.skippedDuplicateCount,
    },
  );
  return {
    summary: `${original.originalFile ? `原件已存为原始简历《${original.originalFile.title}》；` : ""}` +
      `${original.originalFileError ? `原件没有保存（${original.originalFileError}）；` : ""}` +
      `个人资料${selection.profile ? "已保存" : "未变更"}；已保存 ${saved.length} 条经历到本机`,
    details,
    ...(failed.length ? { nextApproval: {
      draft: createExperienceImportApprovalDraft(proposalStore.get(proposal.id)),
      payload: createExperienceImportApprovalPayload(proposalStore.get(proposal.id)),
    } } : {}),
  };
}

/** Kept first and once: the same file is not stored twice, so a retry changes nothing. */
async function keepOriginal(
  proposal: ExperienceImportProposal,
  proposalStore: ExperienceImportProposalStore,
  originals: OriginalResumeWriter | undefined,
): Promise<Pick<ExperienceImportResultDetails, "originalFile" | "originalFileError">> {
  const content = proposalStore.originalContent(proposal.id);
  if (!content || !originals || !proposal.sourceLabel) return {};
  try {
    const { id, title } = await originals.importContent(proposal.sourceLabel, content);
    proposalStore.markOriginalKept(proposal.id);
    return { originalFile: { fileId: id, title } };
  } catch (error: unknown) {
    return { originalFileError: error instanceof Error ? error.message : "保存失败" };
  }
}

function readPayload(payload: unknown): ExperienceImportApprovalPayload {
  if (!payload || typeof payload !== "object" ||
    typeof (payload as { proposalId?: unknown }).proposalId !== "string") {
    throw new Error("经历导入审批 Payload 无效");
  }
  return { proposalId: (payload as { proposalId: string }).proposalId };
}

/**
 * A selection sent by the approval card is final: a list that is empty or
 * absent means "none of that kind". Only callers that send no selection at
 * all (CLI / auto-approve) get the proposal's default selection.
 */
function readSelection(value: unknown, proposal: ReturnType<ExperienceImportProposalStore["get"]>) {
  const explicit = value !== undefined && value !== null;
  const input = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const allowedCandidates = new Set(proposal.candidates.filter((item) => item.selected && !item.savedExperienceId)
    .map((item) => item.candidate.clientId));
  const candidateIds = new Set(readStrings(input.candidateIds, explicit ? [] : [...allowedCandidates]));
  for (const id of candidateIds) if (!allowedCandidates.has(id)) throw new Error("只能确认当前导入提案中的经历");
  const fields = new Map(proposal.profileFields.map((field) => [field.field, field]));
  const selected = input.profileFields !== undefined ? readProfileFields(input.profileFields)
    : explicit ? [] : proposal.profileFields.filter((field) => field.selectedByDefault)
      .map((field) => ({ field: field.field, value: field.proposedValue }));
  const profile: ProfileContactUpdate = {};
  for (const { field, value: next } of selected) {
    if (!fields.has(field)) throw new Error("只能确认当前导入提案中的个人资料字段");
    profile[field] = next;
  }
  return { candidateIds, profile: Object.keys(profile).length ? profile : undefined };
}

function readStrings(value: unknown, fallback: string[]): string[] {
  if (value === undefined) return fallback;
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) throw new Error("经历选择无效");
  return value;
}

function readProfileFields(value: unknown): Array<{ field: keyof ProfileContactUpdate; value: string }> {
  if (!Array.isArray(value)) throw new Error("个人资料选择无效");
  return value.map((item) => {
    if (!item || typeof item !== "object" || typeof (item as { field?: unknown }).field !== "string" ||
      typeof (item as { value?: unknown }).value !== "string") throw new Error("个人资料选择无效");
    const field = (item as { field: keyof ProfileContactUpdate }).field;
    const value = (item as { value: string }).value.trim();
    if (!value) throw new Error("导入资料字段不能为空；请取消勾选而不是清空");
    return { field, value };
  });
}
