import type { JdRequirement } from "../api/types.js";
import type { MatchGap, MatchGapSeverity, MatchHighlight } from "./types.js";

type ModelHighlight = Pick<MatchHighlight, "requirementId" | "summary" | "evidence">;
type ModelGap = Pick<MatchGap, "requirementId" | "explanation" | "suggestion">;

/**
 * Binds highlights and gaps to the saved JD. The model only chooses which requirement it is
 * talking about; the requirement text and its severity are JD facts and come from the JD.
 */
export function bindMatchToRequirements(
  requirements: readonly JdRequirement[],
  highlights: readonly ModelHighlight[],
  gaps: readonly ModelGap[],
): { highlights: MatchHighlight[]; gaps: MatchGap[] } {
  const byId = new Map(requirements
    .filter((requirement) => requirement.id.trim())
    .map((requirement) => [requirement.id, requirement] as const));
  const cited = [...highlights, ...gaps].map((item) => item.requirementId);

  const unknown = [...new Set(cited.filter((id) => !byId.has(id)))];
  if (unknown.length) {
    throw new Error(
      `requirementId 不属于目标 JD：${unknown.join("、")}。` +
      `只能使用 get_jd 返回的 requirements[].id：${[...byId.keys()].join("、") || "（该 JD 没有结构化要求，请传空数组）"}`,
    );
  }
  const covered = new Set(cited);
  const omitted = [...byId.values()].filter((requirement) =>
    requirementSeverity(requirement) === "must_have" && !covered.has(requirement.id));
  if (omitted.length) {
    throw new Error(
      "以下必须项既不在 highlights 也不在 gaps 中，不得省略；有证据的放入 highlights，否则如实放入 gaps：" +
      omitted.map((requirement) => `${requirement.id}「${requirement.text}」`).join("、"),
    );
  }
  return {
    highlights: highlights.map((item) => ({
      requirementId: item.requirementId,
      requirementText: byId.get(item.requirementId)!.text,
      summary: item.summary,
      evidence: item.evidence,
    })),
    gaps: gaps.map((item) => ({
      requirementId: item.requirementId,
      requirementText: byId.get(item.requirementId)!.text,
      severity: requirementSeverity(byId.get(item.requirementId)!),
      ...(isDuty(byId.get(item.requirementId)!) ? { duty: true } : {}),
      explanation: item.explanation,
      suggestion: item.suggestion,
    })),
  };
}

function isDuty(requirement: JdRequirement): boolean {
  return requirement.v2Category === "responsibility";
}

/** Nobody is turned down for a duty they have not done yet, so a duty weighs like an advantage. */
function requirementSeverity(requirement: JdRequirement): MatchGapSeverity {
  if (isDuty(requirement) && requirement.v2Importance !== "optional") return "preferred";
  if (requirement.v2Importance) return requirement.v2Importance;
  if (requirement.importance === "high") return "must_have";
  return requirement.importance === "medium" ? "preferred" : "optional";
}
