import type { ResumeSourceExperienceSnapshot, ResumeSourceSnapshot } from "./source-types.js";
import { stableStringify } from "./stable-snapshot.js";

/**
 * True when everything a draft was written from is still there. A fact the user gives in the chat
 * is added below the experience at once, so new text at the end is no reason to refuse the draft
 * that asked for it. Any other change is.
 */
export function sourceStillSupportsDraft(
  saved: ResumeSourceSnapshot,
  current: ResumeSourceSnapshot,
  suppliedFacts: readonly { experienceId: string; text: string }[],
): boolean {
  if (saved.sourceFingerprint === current.sourceFingerprint) return true;
  const now = new Map(current.experiences.map((experience) => [experience.id, experience]));
  const extended = new Set(saved.experiences.flatMap((before) => {
    const after = now.get(before.id);
    return after && isExtended(before, after) ? [before.id] : [];
  }));
  // Only the way the text is divided into facts is newer.
  if (!extended.size && saved.evidenceSplit === current.evidenceSplit) return false;
  // A fact that is gone again was withdrawn by the user.
  if (suppliedFacts.some(({ experienceId, text }) => extended.has(experienceId) &&
    !now.get(experienceId)!.content.includes(text.trim()))) return false;
  return comparable(saved, extended) === comparable(current, extended);
}

/** The text a draft used is unchanged, or only has the facts the user gave since then below it. */
export function sourceTextStillSupports(
  before: Readonly<ResumeSourceExperienceSnapshot>,
  after: Readonly<ResumeSourceExperienceSnapshot>,
  suppliedFacts: readonly { experienceId: string; text: string }[],
): boolean {
  if (before.content === after.content) return true;
  return isExtended(before, after) && suppliedFacts.every(({ experienceId, text }) =>
    experienceId !== before.id || after.content.includes(text.trim()));
}

/** The old text is still there, whole, followed by something on a line of its own. */
function isExtended(
  before: Readonly<ResumeSourceExperienceSnapshot>,
  after: Readonly<ResumeSourceExperienceSnapshot>,
): boolean {
  const text = before.content?.trimEnd();
  return Boolean(text) && after.content.startsWith(`${text}\n`) &&
    after.content.trimEnd().length > text.length;
}

function comparable(snapshot: ResumeSourceSnapshot, extended: ReadonlySet<string>): string {
  const {
    capturedAt: _capturedAt, sourceFingerprint: _fingerprint, evidenceSplit: _split, ...rest
  } = snapshot;
  return stableStringify({
    ...rest,
    experiences: rest.experiences.map((experience) => {
      if (!extended.has(experience.id)) return experience;
      const {
        content: _content, contentHash: _contentHash, revisionId: _revisionId,
        serverRevisionHash: _serverRevisionHash, updatedAt: _updatedAt, ...facts
      } = experience;
      return facts;
    }),
  });
}
