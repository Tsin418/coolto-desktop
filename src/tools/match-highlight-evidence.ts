import type { ExperienceReader } from "../api/types.js";
import { stripMaterialMarkers } from "../experience/material-content.js";
import { validateMatchExperienceReferences } from "../match/experience-evidence-validator.js";
import type { MatchHighlight, MatchReportExperienceReference } from "../match/types.js";

/**
 * Validates usedExperiences (eligibility + frozen revision), then requires every
 * highlight evidence to cite one of those exact revisions with a quote that
 * appears verbatim in the revision content the host just validated.
 */
export async function validateMatchEvidence(
  reader: ExperienceReader,
  references: MatchReportExperienceReference[],
  highlights: readonly MatchHighlight[],
  signal?: AbortSignal,
): Promise<void> {
  const contents = new Map<string, string>();
  await validateMatchExperienceReferences({
    searchExperiences: (options, abort) => reader.searchExperiences(options, abort),
    getExperience: async (experienceId, abort) => {
      const experience = await reader.getExperience(experienceId, abort);
      const content = experience.currentRevision?.content;
      // Quotes come from the text the model read, which has no lines of the app in it.
      if (content !== undefined) contents.set(experienceId, stripMaterialMarkers(content));
      return experience;
    },
  }, references, signal);
  const used = new Map(references.map((reference) =>
    [reference.experienceId, reference] as const));
  highlights.forEach((highlight, h) => highlight.evidence.forEach((evidence, e) => {
    const at = `highlights[${h}].evidence[${e}]`;
    const reference = used.get(evidence.experienceId);
    if (!reference) {
      throw new Error(
        `${at} 引用的经历不在 usedExperiences 中。证据只能来自本次用 get_experience 读取、` +
        "当前可用（未归档、未删除、无冲突或失败）且已列入 usedExperiences 的经历；" +
        "请补充 usedExperiences 或删除这条证据后重试。",
      );
    }
    if (
      evidence.revisionId !== reference.revisionId ||
      evidence.revisionContentHash !== reference.contentHash
    ) {
      throw new Error(
        `${at} 的 revisionId / revisionContentHash 与 usedExperiences 中同一经历不一致；` +
        "请重新 get_experience，并让证据与 usedExperiences 使用同一当前版本。",
      );
    }
    const quote = normalizeQuoteText(evidence.sourceQuote).trim();
    const content = contents.get(evidence.experienceId);
    if (!quote || content === undefined || !normalizeQuoteText(content).includes(quote)) {
      throw new Error(
        `${at} 的 sourceQuote 未逐字出现在所引用经历的当前正文中；` +
        "请从 get_experience 返回的正文中逐字摘录，不得改写、拼接或编造。",
      );
    }
  }));
}

/** Same normalization as educationCoursework sourceQuote grounding (NFKC; quote trimmed). */
function normalizeQuoteText(value: string): string {
  return value.normalize("NFKC");
}
