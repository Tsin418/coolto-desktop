import type {
  BulletEvidenceBinding,
  ResumeSourceRequirementSnapshot,
  ResumeSourceSnapshot,
} from "../source-types.js";
import { resumeSourceRequirements } from "../source-strategy.js";

export function isMustHave(
  requirement: ResumeSourceRequirementSnapshot,
): boolean {
  return (
    requirement.v2Importance === "must_have" ||
    (requirement.v2Importance === null && requirement.importance === "high")
  );
}

export function calculateRequirementQuality(
  snapshot: ResumeSourceSnapshot,
  bindings: readonly BulletEvidenceBinding[],
) {
  const covered = new Set(
    bindings.flatMap((binding) => [...binding.matchedRequirementIds]),
  );
  const requirements = resumeSourceRequirements(snapshot);
  const mustHave = requirements.filter(isMustHave);
  const totalWeight = requirements.reduce((sum, requirement) => sum + weight(requirement), 0);
  const coveredWeight = requirements
    .filter((requirement) => covered.has(requirement.id))
    .reduce((sum, requirement) => sum + weight(requirement), 0);
  return {
    coveredIds: [...covered],
    weightedCoverage: ratio(coveredWeight, totalWeight),
    mustHaveCoverage: ratio(
      mustHave.filter((requirement) => covered.has(requirement.id)).length,
      mustHave.length,
    ),
    uncoveredMustHave: mustHave.filter((requirement) => !covered.has(requirement.id)),
  };
}

export function sourceSupportsRequirement(
  snapshot: ResumeSourceSnapshot,
  requirement: ResumeSourceRequirementSnapshot,
): boolean {
  return snapshot.experiences.some((experience) => {
    return textSupportsRequirement(
      requirement,
      `${experience.content} ${experience.tags.join(" ")}`,
    );
  });
}

export function textSupportsRequirement(
  requirement: ResumeSourceRequirementSnapshot,
  text: string,
): boolean {
  return requirementCoveredBy(requirement, text.toLocaleLowerCase());
}

export function matchedRequirementIdsForText(
  snapshot: ResumeSourceSnapshot,
  text: string,
): string[] {
  const haystack = text.toLocaleLowerCase();
  return resumeSourceRequirements(snapshot)
    .filter((requirement) => requirementCoveredBy(requirement, haystack))
    .map((requirement) => requirement.id);
}

function requirementCoveredBy(
  requirement: ResumeSourceRequirementSnapshot,
  haystack: string,
): boolean {
  return requirementTerms(requirement).some((term) =>
    containsTerm(haystack, term) || equivalentTerms(term).some((equivalent) =>
      containsTerm(haystack, equivalent)
    )
  );
}

const EQUIVALENT_TERM_GROUPS = [
  ["金融建模", "财务建模", "财务模型", "金融模型", "financial modeling", "financial model"],
  ["办公常用工具", "办公工具", "microsoft office", "office", "excel", "word", "powerpoint", "powerbi", "ppt"],
  // Whole-word matching means "Go" no longer reaches "Golang": name them as one language.
  ["go", "golang"],
] as const;

/** A term picks a synonym group only through a whole-term anchor ("wordpress" is not "word"). */
function equivalentTerms(term: string): readonly string[] {
  return EQUIVALENT_TERM_GROUPS.find((group) =>
    group.some((anchor) => containsTerm(term, anchor))
  ) ?? [];
}

const CJK_TEXT = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const LATIN_LETTER = /\p{Script=Latin}/u;

/**
 * CJK terms keep substring matching (no word spacing to anchor on). Latin
 * terms must not continue into a neighbouring Latin letter: "go" is not in
 * "algorithm"/"google", "ai" is not in "email", "java" is not in
 * "javascript". Only letters block, so "C++"/"C#" match as whole terms and
 * "Python+SQL", "HTML5" or "熟悉Go语言" still count.
 */
function containsTerm(text: string, term: string): boolean {
  if (CJK_TEXT.test(term)) return text.includes(term);
  for (
    let index = text.indexOf(term);
    index >= 0;
    index = text.indexOf(term, index + 1)
  ) {
    const before = text[index - 1] ?? "";
    const after = text[index + term.length] ?? "";
    if (
      !(LATIN_LETTER.test(before) && LATIN_LETTER.test(term[0]!)) &&
      !(LATIN_LETTER.test(after) && LATIN_LETTER.test(term.at(-1)!))
    ) {
      return true;
    }
  }
  return false;
}

function requirementTerms(requirement: ResumeSourceRequirementSnapshot): string[] {
  const explicit = requirement.keywords
    .map((keyword) => keyword.trim().toLocaleLowerCase())
    .filter((keyword) => keyword.length >= 2);
  if (explicit.length) return explicit;
  return requirement.text
    .toLocaleLowerCase()
    .split(/[^\p{L}\p{N}+#.]+/u)
    .filter((term) => term.length >= 2);
}

function weight(requirement: ResumeSourceRequirementSnapshot): number {
  if (requirement.weight !== null) return Math.max(0, requirement.weight);
  return requirement.importance === "high" ? 1 : requirement.importance === "medium" ? 0.6 : 0.3;
}

function ratio(numerator: number, denominator: number): number {
  return denominator ? Number((numerator / denominator).toFixed(4)) : 1;
}
