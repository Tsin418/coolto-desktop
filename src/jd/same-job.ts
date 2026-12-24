import type { JdProposal, JdProposalRequirement } from "./types.js";

const text = (value: string) => value.replace(/\s+/gu, "");
const alike = (a: string, b: string) => text(a).includes(text(b)) || text(b).includes(text(a));

/**
 * A correction takes the place of its first version, and what is replaced is gone. So one needs more
 * than a common title ("产品经理", twice, without a company) or one requirement every job has: the
 * posting text is the same, or most requirements are. One text can hold several jobs.
 */
export function isSameJob(
  left: Pick<JdProposal, "rawText" | "title" | "company" | "location" | "requirements">,
  right: { rawText: string; title: string; company: string | null; location?: string | null; requirements: JdProposalRequirement[] },
): boolean {
  const shared = left.requirements.filter((mine) =>
    right.requirements.some((other) => text(mine.text) === text(other.text))).length;
  const fewer = Math.min(left.requirements.length, right.requirements.length);
  const sameText = alike(left.rawText, right.rawText);
  // One role in two cities: often word for word the same, and still two jobs.
  if (!sameText && left.location && right.location && left.location !== right.location) return false;
  if (left.title.trim() === right.title.trim() && left.company === right.company) {
    return sameText || shared * 2 > fewer || (fewer === 0 && left.company !== null);
  }
  return sameText && (fewer === 0 ? alike(left.title, right.title) : shared * 2 > fewer);
}

/** Which undecided job a new one corrects: the one with its very text before one that only looks like it. */
export function correctedJob(undecided: readonly JdProposal[], job: Parameters<typeof isSameJob>[1]): JdProposal | undefined {
  const same = undecided.filter((item) => isSameJob(item, job));
  return same.find((item) => text(item.rawText) === text(job.rawText)) ?? same[0];
}
