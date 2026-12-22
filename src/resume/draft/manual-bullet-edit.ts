import { EvidenceValidationError } from "../evidence-error.js";
import { extractEvidenceNumbers } from "../evidence-numbers.js";
import { applyCandidatePatch, type PatchedResumeCandidate } from "../workspace/candidate-patch.js";
import { supplementalNumericEvidenceForBullet } from "../workspace/agent-content-state.js";
import { ResumeWorkspaceError } from "../workspace/errors.js";
import type { ResumeWorkspace } from "../workspace/types.js";

/**
 * Replaces the text of one line by hand. A line written only from facts added in the chat has no
 * excerpt in the stored experience, so it has no binding; its source is the added fact.
 */
export function editBulletByHand(
  source: ResumeWorkspace,
  bulletId: string,
  text: string,
): PatchedResumeCandidate {
  const binding = source.bindings.find((candidate) => candidate.bulletId === bulletId);
  const unbound = linesWithoutBinding(source);
  if (!binding) return editUnboundBullet(source, bulletId, text, unbound);
  try {
    return applyCandidatePatch(
      source.sourceSnapshot, source.structure, source.bindings,
      [{ op: "replace_bullet", bulletId, binding: { ...structuredClone(binding), bulletText: text } }],
      new Map(source.bindings.flatMap((candidate) => {
        const evidence = addedFacts(source, candidate.bulletId, candidate.sourceExperienceId);
        return evidence ? [[candidate.bulletId, evidence]] : [];
      })),
      unbound,
    );
  } catch (error: unknown) {
    if (error instanceof EvidenceValidationError && error.code === "unsupported_numeric_claim" &&
      error.bulletId === bulletId) {
      const cited = [...binding.excerpts.map((excerpt) => excerpt.sourceQuote),
        addedFacts(source, bulletId, binding.sourceExperienceId)].join("\n");
      throw unsupportedNumbers(text, cited);
    }
    throw error;
  }
}

function editUnboundBullet(
  source: ResumeWorkspace,
  bulletId: string,
  text: string,
  unbound: ReadonlySet<string>,
): PatchedResumeCandidate {
  const structure = structuredClone(source.structure);
  const item = structure.sections.flatMap((section) => section.items)
    .find((candidate) => candidate.bullets.some((bullet) => bullet.id === bulletId));
  const bullet = item?.bullets.find((candidate) => candidate.id === bulletId);
  if (!item || !bullet || !unbound.has(bulletId)) {
    throw new ResumeWorkspaceError("bullet_not_found", `Bullet ${bulletId} was not found.`);
  }
  const cited = addedFacts(source, bulletId, item.source_experience_id ?? "");
  const supported = extractEvidenceNumbers(cited);
  if (extractEvidenceNumbers(text).some((value) => !supported.includes(value))) {
    throw unsupportedNumbers(text, cited);
  }
  bullet.text = text;
  return { structure, bindings: structuredClone(source.bindings) };
}

/** Lines whose source is recorded, but not as an excerpt of a stored experience. */
function linesWithoutBinding(source: ResumeWorkspace): Set<string> {
  const bound = new Set(source.bindings.map((binding) => binding.bulletId));
  const added = new Set((source.supplementalEvidence ?? []).map((entry) => entry.evidenceId));
  return new Set((source.bulletProvenance ?? []).filter((entry) =>
    !bound.has(entry.bulletId) && (entry.origin === "agent_augmented" ||
      (entry.evidenceIds.length > 0 && entry.evidenceIds.every((id) => added.has(id))))
  ).map((entry) => entry.bulletId));
}

function addedFacts(source: ResumeWorkspace, bulletId: string, experienceId: string): string {
  return supplementalNumericEvidenceForBullet(source, source.bulletProvenance, bulletId, experienceId);
}

function unsupportedNumbers(text: string, cited: string): Error {
  const supported = extractEvidenceNumbers(cited);
  const missing = [...new Set(extractEvidenceNumbers(text))].filter((value) => !supported.includes(value));
  return new Error(`“${missing.join("、")}”在你的经历里没有出处，这处修改没有保存。` +
    "请先在聊天中补充这条事实，或换成经历里已有的数字。");
}
