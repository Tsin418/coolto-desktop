import { belowStandardShortfalls } from "../../resume/workspace/below-standard-delivery.js";
import { missingCriticalSkillEvidence } from "../../resume/workspace/critical-skill-gate.js";
import { resumeGenerationReadiness } from "../../resume/workspace/generation-readiness.js";
import type { ResumeWorkspace } from "../../resume/workspace/types.js";
import { canPolishLayout, usableHintText } from "../../resume/workspace/usable-hint.js";
import { workspaceContentChanged } from "./resume-drafts/draft-content.js";

/** A draft the user can take as it is, and what it still lacks. */
export interface UsableResumeFeedback {
  hint: string;
  canPolish: boolean;
  /** Must-have skills of the job that no experience mentions. */
  missingSkills: string[];
}

export interface ResumeRunFeedbackState {
  ready: boolean;
  targetingQuality?: "standard" | "limited";
  violationCodes: string[];
  blockerCodes: string[];
  warningCodes?: string[];
  materialQuestion?: string;
  usable?: UsableResumeFeedback;
  /** The draft the run started from still has the same text. */
  unchanged?: boolean;
  /** The run changed a draft that was there before; the user still accepts or rejects it. */
  pending?: boolean;
  /** Before the run, new contact data of the profile was taken over. */
  contactUpdated?: boolean;
  /** The user asked for a fuller page in this run. */
  polished?: boolean;
}

export function resumeRunFeedbackState(
  workspace: ResumeWorkspace | undefined,
  base?: ResumeWorkspace,
  contactUpdated = false,
  polished = false,
): ResumeRunFeedbackState | undefined {
  if (!workspace) return undefined;
  const readiness = resumeGenerationReadiness(workspace);
  const shortfalls = belowStandardShortfalls(workspace);
  return {
    ready: readiness.ready,
    ...(readiness.warnings.some((warning) =>
        warning.code === "critical_skill_evidence_missing"
      ) && workspace.factNeutralAuthorization
      ? { targetingQuality: "limited" as const }
      : workspace.evidenceAssessment?.targetingQuality
        ? { targetingQuality: workspace.evidenceAssessment.targetingQuality }
        : {}),
    violationCodes: workspace.compileResult.violations.map((item) => item.code),
    blockerCodes: readiness.blockers.map((item) => item.code),
    warningCodes: readiness.warnings.map((item) => item.code),
    ...(!base ? {} : workspaceContentChanged(base, workspace) ? { pending: true } : { unchanged: true }),
    ...(contactUpdated ? { contactUpdated } : {}),
    ...(polished ? { polished } : {}),
    ...(shortfalls ? { usable: {
      hint: usableHintText(
        shortfalls.filter((code) => code !== "critical_skill_evidence_missing"),
        workspace.compileResult,
      ),
      canPolish: !polished && canPolishLayout(shortfalls),
      missingSkills: shortfalls.includes("critical_skill_evidence_missing")
        ? missingCriticalSkillEvidence(workspace).map(({ text }) => text) : [],
    } } : {}),
    ...(workspace.materialRequest?.question
      ? { materialQuestion: workspace.materialRequest.question }
      : {}),
  };
}
