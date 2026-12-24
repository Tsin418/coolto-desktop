import type { JdProposal, JdProposalRequirement } from "./types.js";

/**
 * A correction takes the place of its first version, and what is replaced is gone. So one needs more
 * than a common title ("产品经理", twice, without a company) or one requirement every job has: the
 * posting text is the same, or most requirements are. One text can hold several jobs.
 */
export function isSameJob(
  left: Pick<JdProposal, "rawText" | "title" | "company" | "requirements">,
  right: { rawText: string; title: string; company: string | null; requirements: JdProposalRequirement[] },
): boolean {
  const text = (value: string) => value.replace(/\s+/gu, "");
  const alike = (a: string, b: string) => text(a).includes(text(b)) || text(b).includes(text(a));
  const shared = left.requirements.filter((mine) =>
    right.requirements.some((other) => text(mine.text) === text(other.text))).length;
  const fewer = Math.min(left.requirements.length, right.requirements.length);
  const sameText = alike(left.rawText, right.rawText);
  if (left.title.trim() === right.title.trim() && left.company === right.company) {
    return sameText || shared * 2 > fewer || (fewer === 0 && left.company !== null);
  }
  return sameText && (fewer === 0 ? alike(left.title, right.title) : shared * 2 > fewer);
}
