import { randomUUID } from "node:crypto";

import type { LocalResumeDraft } from "../../../resume/draft/types.js";
import type { ResumeWorkspace } from "../../../resume/workspace/types.js";
import {
  changedBullets,
  draftChangedError,
  draftHead,
  sameDraftHead,
  workspaceContentChanged,
} from "./draft-content.js";

export interface ResumeDraftChangeProposal {
  artifactId: string;
  /** The draft workspace the AI edit started from (captured when the user sent the message). */
  base: ResumeWorkspace;
  proposed: ResumeWorkspace;
  summary: string;
}

/**
 * Turns an AI edit into the draft's pending change. Returns the draft itself when there is
 * nothing new to propose: no content change, the same change already pending, or a change
 * the user already accepted (a late end-of-run call must not re-create it as pending, where
 * Reject would revert it). Throws when the draft moved past `base` meanwhile: writing the
 * proposal would hide that manual edit or restore, and Reject would roll back to `base`.
 */
export function applyDraftChangeProposal(
  draft: LocalResumeDraft,
  input: ResumeDraftChangeProposal,
  now = new Date().toISOString(),
): LocalResumeDraft {
  if (!workspaceContentChanged(input.base, input.proposed)) return draft;
  const proposed = draftHead(input.proposed);
  const pending = draft.pendingChange;
  if (!pending && sameDraftHead(draftHead(draft.workspace), proposed)) return draft;
  if (pending && sameDraftHead(draftHead(pending.proposed), proposed)) return draft;
  const base = draftHead(input.base);
  const startedHere = sameDraftHead(draftHead(draft.workspace), base) ||
    // The same AI run refining its own pending proposal.
    (pending !== null && sameDraftHead(pending.startedFrom ?? draftHead(pending.base), base));
  if (!startedHere) throw draftChangedError(draft.workspace.revision);
  // A change on top of an undecided one: the user has accepted neither, so Reject undoes both.
  const undecided = pending?.base ?? input.base;
  return {
    ...draft,
    updatedAt: now,
    workspace: structuredClone(input.proposed),
    pendingChange: {
      id: randomUUID(),
      createdAt: now,
      summary: input.summary.trim() || "AI 修改简历内容",
      changedBulletIds: changedBullets(undecided, input.proposed),
      base: structuredClone(undecided),
      startedFrom: base,
      proposed: structuredClone(input.proposed),
    },
  };
}
