import type { ResumeWorkspaceStatus } from
  "../../../../resume/workspace/types.js";
import {
  resumeBlockedReason,
  type ResumeBlockedReason,
} from "../../../../resume/workspace/blocked-reason.js";
import type { ResumeDraftDetail } from "../../../shared/types.js";
import { translate } from "../i18n/locale.js";

/** Why Save and Export are disabled for this draft; undefined when they are not. */
export function resumeDraftBlockedReason(
  draft: Pick<ResumeDraftDetail, "generationReadiness" | "compileResult" | "pendingChange">,
): ResumeBlockedReason | undefined {
  return resumeBlockedReason({
    blockers: draft.generationReadiness.blockers,
    violations: draft.compileResult.violations,
    pendingChange: Boolean(draft.pendingChange),
  });
}

export function resumeDraftProgressLabel(input: {
  workspaceStatus?: ResumeWorkspaceStatus;
  generationReady?: boolean;
}): string {
  if (input.generationReady === true) return "";
  if (input.workspaceStatus === "needs_user_decision") {
    return translate("等待补充材料");
  }
  if (input.workspaceStatus === "needs_revision") {
    return translate("需要继续完善");
  }
  if (input.workspaceStatus === "layout_qualified" ||
      input.workspaceStatus === "ready_for_approval") {
    return translate("等待内容确认");
  }
  return input.workspaceStatus ? translate("生成未完成") : "";
}
