import type { LocalResumeDraft } from "../../../resume/draft/types.js";
import {
  draftChangedError,
  draftHead,
  sameDraftHead,
  type ResumeDraftHead,
} from "./draft-content.js";

export interface DraftSaveOptions {
  /**
   * The head the caller's change was derived from. The save is refused unless the draft on
   * disk still has this head (or already holds the incoming content), so an AI write can
   * never silently replace a manual edit, restore or Accept that landed meanwhile.
   */
  expectedHead?: ResumeDraftHead;
  /** The user brings the draft back from an export, also when it was deleted in this session. */
  restore?: boolean;
}

/** Runs inside the per-artifact write lock, against the copy currently on disk. */
export function assertDraftWritable(
  current: LocalResumeDraft | undefined,
  incoming: LocalResumeDraft,
  options: DraftSaveOptions,
): void {
  const expected = options.expectedHead;
  if (expected && !current) throw new Error("本地简历草稿不存在");
  if (!current) return;
  if (
    current.workspace.revision > incoming.workspace.revision &&
    !isPendingChangeRollback(current, incoming)
  ) {
    throw new Error("拒绝覆盖较新的本地简历草稿");
  }
  if (!expected) return;
  const onDisk = draftHead(current.workspace);
  if (sameDraftHead(onDisk, expected)) return;
  if (sameDraftHead(onDisk, draftHead(incoming.workspace))) return;
  throw draftChangedError(current.workspace.revision);
}

function isPendingChangeRollback(
  current: LocalResumeDraft,
  incoming: LocalResumeDraft,
): boolean {
  const pending = current.pendingChange;
  if (!pending || incoming.pendingChange !== null) return false;
  return pending.base.revision === incoming.workspace.revision &&
    JSON.stringify(pending.base.structure) ===
      JSON.stringify(incoming.workspace.structure) &&
    JSON.stringify(pending.base.bindings) ===
      JSON.stringify(incoming.workspace.bindings);
}
