import {
  appendDraftCheckpoint,
  updateDraftWorkspace,
} from "../../../resume/draft/projection.js";
import type {
  LocalResumeDraft,
  ResumeDraftCheckpoint,
} from "../../../resume/draft/types.js";
import type { ResumeWorkspace } from "../../../resume/workspace/types.js";

/** Satisfied by both ResumeDraftService and ResumeDraftFileRepository. */
export interface DraftRestorePort {
  get(artifactId: string): Promise<LocalResumeDraft>;
  save(draft: LocalResumeDraft): Promise<void>;
  withArtifactOperationLock<T>(artifactId: string, task: () => Promise<T>): Promise<T>;
}

/**
 * The one restore path behind resume-drafts:restore and library:restore-checkpoint. The
 * checkpoint content becomes a NEW head revision (the repository refuses to overwrite a
 * newer head with an older revision), recorded as a "restored" checkpoint in the same write.
 */
export function restoreDraftCheckpoint(
  drafts: DraftRestorePort,
  input: { artifactId: string; checkpointId: string; missing: () => Error },
): Promise<LocalResumeDraft> {
  return drafts.withArtifactOperationLock(input.artifactId, async () => {
    const draft = await drafts.get(input.artifactId);
    const checkpoint = draft.checkpoints.find((item) => item.id === input.checkpointId);
    if (!checkpoint) throw input.missing();
    const conversationId = draft.conversationIds[0];
    if (!conversationId) throw new Error("本地简历缺少关联对话");
    const workspace = restoredWorkspace(checkpoint, draft.workspace.revision + 1);
    const restored: LocalResumeDraft = {
      ...updateDraftWorkspace(draft, conversationId, workspace),
      pendingChange: null,
    };
    const withCheckpoint = appendDraftCheckpoint(restored, "restored", `恢复：${checkpoint.label}`);
    await drafts.save(withCheckpoint);
    return withCheckpoint;
  });
}

/**
 * A checkpoint measured at its own revision keeps that measurement under the new revision
 * (the content is identical), so a qualified checkpoint stays exportable. One that was not
 * measured at its own revision keeps its old observation and still needs a recompile.
 */
function restoredWorkspace(
  checkpoint: ResumeDraftCheckpoint,
  revision: number,
): ResumeWorkspace {
  const source = structuredClone(checkpoint.workspace);
  if (source.compileObservedRevision !== source.revision) {
    return { ...source, revision };
  }
  return {
    ...source,
    revision,
    compileObservedRevision: revision,
    ...(source.bestSnapshot?.revision === source.revision
      ? { bestSnapshot: { ...source.bestSnapshot, revision } }
      : {}),
  };
}
