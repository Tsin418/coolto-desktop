import { stopFactNeutralClosure } from "./fact-neutral-stall.js";
import { initialMaterialQuestion } from "./material-question.js";
import { createResumeMaterialRequest } from "./material-request.js";
import type { ResumeMaterialRequestKind } from "./material-request-types.js";
import type { ResumeWorkspace } from "./types.js";
import { isDeliverable } from "./usable-delivery.js";

/**
 * Writing got stuck. A usable draft needs no question, and a resume asks for material only
 * once: after that it ends with what there is.
 */
export function askForMaterialOnce(
  workspace: ResumeWorkspace,
  stall: {
    kind: Extract<ResumeMaterialRequestKind, "page_fill_stalled" | "tail_repair_stalled">;
    reason: string;
    question: string;
  },
): ResumeWorkspace {
  if (workspace.layoutPolish || isDeliverable(workspace)) return workspace;
  if (workspace.materialQuestionAskedAt) {
    return stopFactNeutralClosure({ workspace, kind: stall.kind, reason: stall.reason });
  }
  return {
    ...workspace,
    status: "needs_user_decision",
    materialQuestionAskedAt: new Date().toISOString(),
    materialRequest: createResumeMaterialRequest(workspace, {
      kind: stall.kind,
      reason: stall.reason,
      question: initialMaterialQuestion(stall.question),
      discoveryStage: "guidance",
    }),
  };
}
