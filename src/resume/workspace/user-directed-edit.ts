import type { resumeAgentNextAction } from "./agent-next-action.js";
import type { ResumeWriteParams } from "./agent-write-rejection.js";
import { usableBelowStandard } from "./below-standard-delivery.js";
import { resumeGenerationReadiness } from "./generation-readiness.js";
import type { ResumeWorkspace } from "./types.js";
import { isDeliverable } from "./usable-delivery.js";
import type { ResumeWorkspaceStore } from "./workspace-store.js";

/** What the host knows about the user's current message and a draft that already exists. */
export interface UserDraftEdit {
  requested(): boolean;
  /** The user's change is in the draft: nothing else is due for this message. */
  applied(): void;
}

/** A plain text change is handled like one on a finished draft. */
export const USER_EDIT_ACTION = { mode: "stop" } as const satisfies ReturnType<typeof resumeAgentNextAction>;

export const USER_EDIT_HINT =
  "若用户本轮要求改动已有文字，直接用 apply_resume_content 的 bulletUpdates 修改，不受 nextAction 限制；不要先追问素材";

/**
 * The steps that fill a page must not stand between users and their own text: a complete page
 * takes the change they asked for whatever the next step is. Facts, evidence and layout are
 * checked as for every other write, and the gates stay as they are.
 */
export function isUserDirectedEdit(
  workspace: ResumeWorkspace,
  params: ResumeWriteParams,
  edit: UserDraftEdit | undefined,
): boolean {
  return Boolean(edit?.requested()) &&
    Boolean(params.bulletUpdates?.length || params.items?.length) &&
    usableBelowStandard(workspace);
}

/** A fact the user has just taken out must not come back as the next thing to write. */
export function userEditReceipt({ workspace, operation }: {
  workspace: ResumeWorkspace;
  operation: { appliedItemIds: readonly string[] };
}) {
  return {
    ...(operation.appliedItemIds.length && isDeliverable(workspace) ? { nextAction: USER_EDIT_ACTION } : {}),
    note: "用户要求的改动写入后本轮即结束；不要继续改写其他内容，也不要重复之前的补充邀约",
  };
}

/** The change does not answer an open question, so the question stays for a later message. */
export function finishUserEdit<Written extends {
  workspace: ResumeWorkspace;
  operation: { appliedItemIds: readonly string[] };
}>(
  store: ResumeWorkspaceStore,
  before: ResumeWorkspace,
  written: Written,
  edit: UserDraftEdit | undefined,
): Written {
  if (!written.operation.appliedItemIds.length) return written;
  edit?.applied();
  const after = written.workspace;
  if (before.status !== "needs_user_decision" || !after.materialRequest ||
    resumeGenerationReadiness(after).ready) return written;
  return { ...written, workspace: store.replace({ ...after, status: before.status }, after.revision) };
}
