import {
  isMustHave,
  sourceSupportsRequirement,
  textSupportsRequirement,
} from "../quality/requirement-coverage.js";
import type { ResumeSourceRequirementSnapshot } from "../source-types.js";
import { resumeSourceRequirements } from "../source-strategy.js";
import type { ResumeWorkspace } from "./types.js";

const SKILL_CATEGORIES = new Set([
  "technology", "technical", "skill", "skills", "tech", "tech_stack",
]);

export function missingCriticalSkillEvidence(
  workspace: Pick<ResumeWorkspace, "sourceSnapshot" | "supplementalEvidence">,
): ResumeSourceRequirementSnapshot[] {
  return resumeSourceRequirements(workspace.sourceSnapshot)
    .filter(isCriticalSkill)
    .filter((requirement) =>
      !sourceSupportsRequirement(workspace.sourceSnapshot, requirement) &&
      !(workspace.supplementalEvidence ?? []).some((evidence) =>
        textSupportsRequirement(requirement, evidence.text),
      ),
    );
}

export function criticalSkillWarning(workspace: ResumeWorkspace) {
  const missing = missingCriticalSkillEvidence(workspace);
  if (!missing.length) return undefined;
  return {
    code: "critical_skill_evidence_missing" as const,
    message: `目标岗位关键能力缺少可核验经历支持：${missing
      .map((requirement) => requirement.text).join("、")}`,
  };
}

function isCriticalSkill(requirement: ResumeSourceRequirementSnapshot): boolean {
  if (!isMustHave(requirement)) return false;
  const v2Category = requirement.v2Category?.trim().toLocaleLowerCase();
  if (v2Category) return SKILL_CATEGORIES.has(v2Category);
  return SKILL_CATEGORIES.has(requirement.category.trim().toLocaleLowerCase());
}
