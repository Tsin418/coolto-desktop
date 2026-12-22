import {
  fileRecordId, boundedText, isPlainRecord, plainList, plainRecord, timestampText, type PlainRecord,
} from "../../../../privacy/restore-data.js";
import type { LocalResumeDraft } from "../../../../resume/draft/types.js";
import { sha256, stableStringify } from "../../../../resume/stable-snapshot.js";
import { toResumeDraftDetail } from "../../resume-drafts/draft-view.js";
import { findReadable } from "../../sync/readable-records.js";
import { RestoreSelection, type RestoreInput, type RestorePart } from "./restore-plan.js";

/** Resume drafts with their history, still usable by the editor, the export and the Agent. */
export const planDraftRestore: RestorePart = async (input) => {
  const { drafts, ownerId } = input.targets;
  const present = await drafts.keptIds();
  const selection = new RestoreSelection<{ id: string; draft: LocalResumeDraft }>("draft");
  for (const value of input.content.drafts) {
    selection.add(() => {
      const draft = readDraft(plainRecord(value, "简历草稿"), ownerId);
      return { id: draft.artifactId, draft };
    }, ({ id }) => present.has(id));
  }
  return {
    counts: [selection.count()],
    write: async () => {
      for (const { draft } of selection.added) {
        await drafts.save(withLinkedRecords(draft, input), { restore: true });
      }
    },
  };
};

function readDraft(value: PlainRecord, ownerId: string): LocalResumeDraft {
  const workspaces = [
    value.workspace,
    ...plainList(value.checkpoints).map((item) => plainRecord(item, "历史版本").workspace),
    ...(isPlainRecord(value.pendingChange) ? [value.pendingChange.base, value.pendingChange.proposed] : []),
  ];
  // The profile inside a workspace belongs to the user here, and the fingerprint covers that id.
  const fingerprints = new Map<string, string>();
  for (const workspace of workspaces) adoptSource(plainRecord(workspace, "简历内容"), ownerId, fingerprints);
  const source = replaceText(value, fingerprints) as PlainRecord;
  const { experienceSync, ...fields } = source;
  const draft = {
    ...fields,
    schemaVersion: "local-resume-draft-v1",
    artifactId: fileRecordId(source.artifactId),
    ownerId,
    conversationIds: plainList(source.conversationIds).filter((id): id is string => typeof id === "string"),
    title: boundedText(source.title, "简历名称", 2_000),
    createdAt: timestampText(source.createdAt),
    updatedAt: timestampText(source.updatedAt),
    workspace: source.workspace,
    checkpoints: plainList(source.checkpoints),
    pendingChange: source.pendingChange ?? null,
    cloudLink: source.cloudLink ?? null,
    // An approval that was still open does not exist here; the Agent asks again when needed.
    ...(isPlainRecord(experienceSync) && experienceSync.status !== "pending_approval"
      ? { experienceSync } : {}),
  } as unknown as LocalResumeDraft;
  // The editor opens every version through this view, so each one has to pass it.
  toResumeDraftDetail(draft);
  for (const checkpoint of draft.checkpoints) toResumeDraftDetail({ ...draft, workspace: checkpoint.workspace });
  const pending = draft.pendingChange;
  if (pending) for (const workspace of [pending.base, pending.proposed]) toResumeDraftDetail({ ...draft, workspace });
  return draft;
}

function adoptSource(workspace: PlainRecord, ownerId: string, fingerprints: Map<string, string>): void {
  const snapshot = plainRecord(workspace.sourceSnapshot, "简历来源");
  const profile = plainRecord(snapshot.profile, "简历来源");
  if (!Array.isArray(plainRecord(workspace.structure, "简历内容").sections)) throw new Error("简历内容无效");
  profile.userId = ownerId;
  const { capturedAt: _capturedAt, sourceFingerprint, ...covered } = snapshot;
  if (typeof sourceFingerprint !== "string" || !/^[0-9a-f]{64}$/u.test(sourceFingerprint)) {
    throw new Error("简历来源无效");
  }
  fingerprints.set(sourceFingerprint, sha256(stableStringify(covered)));
}

function replaceText(value: unknown, replacements: ReadonlyMap<string, string>): unknown {
  if (typeof value === "string") return replacements.get(value) ?? value;
  if (Array.isArray(value)) return value.map((item) => replaceText(item, replacements));
  if (!isPlainRecord(value)) return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, replaceText(item, replacements)]));
}

function withLinkedRecords(draft: LocalResumeDraft, input: RestoreInput): LocalResumeDraft {
  const link = draft.cloudLink;
  const resume = link && typeof link.resumeId === "string"
    ? findReadable(input.targets.syncStore, "resume", link.resumeId) : undefined;
  return resume && resume.operation !== "delete" ? draft : { ...draft, cloudLink: null };
}
