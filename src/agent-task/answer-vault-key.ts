import type { AnswerVaultEntryV1 } from "./answer-vault-types.js";

const TRAILING_PUNCTUATION = /[\s\p{Po}\p{Pd}]+$/u;

/**
 * Identity of a vault question: NFKC, case-folded, whitespace collapsed and
 * trailing ASCII/CJK punctuation removed, so "Expected salary" / "expected
 * salary?" or "期望薪资:" / "期望薪资：" are one answer. The entry keeps the
 * question text exactly as the user wrote it for display.
 */
export function normalizeAnswerQuestionKey(questionKey: string): string {
  return questionKey.normalize("NFKC").toLowerCase()
    .replace(/\s+/gu, " ").trim()
    .replace(TRAILING_PUNCTUATION, "");
}

export function answerSlotKey(entry: Pick<
  AnswerVaultEntryV1, "category" | "questionKey" | "scopeDomains"
>): string {
  return JSON.stringify([
    entry.category,
    normalizeAnswerQuestionKey(entry.questionKey),
    entry.scopeDomains.join("|"),
  ]);
}

/** Keeps only the newest entry per answer slot (older files may hold several). */
export function newestPerAnswerSlot(
  entries: readonly AnswerVaultEntryV1[],
): AnswerVaultEntryV1[] {
  const newest = new Map<string, AnswerVaultEntryV1>();
  for (const entry of entries) {
    const key = answerSlotKey(entry);
    const current = newest.get(key);
    if (!current || isNewer(entry, current)) newest.set(key, entry);
  }
  const kept = new Set(newest.values());
  return entries.filter((entry) => kept.has(entry));
}

export function isNewer(
  candidate: AnswerVaultEntryV1,
  current: AnswerVaultEntryV1,
): boolean {
  return Date.parse(candidate.confirmedAt) >= Date.parse(current.confirmedAt);
}
