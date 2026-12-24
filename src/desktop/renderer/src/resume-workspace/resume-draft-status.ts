import type { ResumeWorkspaceStatus } from
  "../../../../resume/workspace/types.js";
import {
  resumeBlockedReason,
  type ResumeBlockedReason,
} from "../../../../resume/workspace/blocked-reason.js";
import { hasResumeContact } from "../../../../resume/workspace/below-standard-delivery.js";
import type { ResumeDraftDetail } from "../../../shared/types.js";
import { translate } from "../i18n/locale.js";

/** Why Save and Export are disabled for this draft; undefined when they are not. */
export function resumeDraftBlockedReason(
  draft: Pick<ResumeDraftDetail, "generationReadiness" | "compileResult" | "pendingChange"> &
    { structure?: Pick<ResumeDraftDetail["structure"], "contact"> },
): ResumeBlockedReason | undefined {
  return resumeBlockedReason({
    blockers: draft.generationReadiness.blockers,
    violations: draft.compileResult.violations,
    pendingChange: Boolean(draft.pendingChange),
    missingContact: Boolean(draft.structure?.contact) && !hasResumeContact(draft.structure!.contact),
  });
}

export function resumeDraftProgressLabel(input: {
  workspaceStatus?: ResumeWorkspaceStatus;
  generationReady?: boolean;
  usable?: boolean;
  cloudState?: ResumeDraftDetail["cloudState"] | undefined;
}): string {
  if (input.generationReady === true) return "";
  // The user kept it as it is; there is nothing left to wait for.
  if (input.cloudState === "synced") return translate("可以使用，已加入简历库");
  if (input.usable) return translate("可以使用");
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
