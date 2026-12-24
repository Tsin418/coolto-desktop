/** Checks a written text against what it may say: the way resumes check their figures, for a text the user sends. */
import { extractEvidenceNumbers } from "../resume/evidence-numbers.js";
import type { ApplyFacts } from "./apply-facts.js";
import type { ApplySource } from "./apply-types.js";

const LATIN = /(?<![\p{L}\p{N}@./_-])[A-Za-z][A-Za-z0-9+#.]*[A-Za-z0-9+#](?![\p{L}\p{N}@_-])/gu;
/** Words of any letter, so not a name that has to stand in the sources. */
const LETTER_WORDS = new Set([
  "hr", "hi", "hello", "dear", "hiring", "team", "manager", "sir", "madam", "best", "kind", "regards", "sincerely", "thank", "thanks",
  "yours", "resume", "cv", "pdf", "email", "offer", "ai", "app", "it", "english", "chinese", "mandarin",
  "january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december",
]);

/** Figures and names in the text that none of the user's sources holds. A figure of the posting is not theirs either. */
export function unsupportedClaims(text: string, facts: ApplyFacts): string[] {
  const { job } = facts;
  const own = [
    ...facts.sources.map((source) => `${source.title}\n${source.text}`), facts.name, facts.phone, facts.email,
    facts.years === null ? "" : `${facts.years} 年`, job.title, job.company, job.url, job.location,
    ...Object.values(facts.delivery).filter((value) => value !== null),
  ].join("\n");
  const numbers = new Set(extractEvidenceNumbers(own));
  const plain = text.replaceAll(job.url || "\0", " ");
  const figures = extractEvidenceNumbers(plain).filter((value) => !numbers.has(value));
  const known = new Set(`${own}\n${job.text}`.toLowerCase().match(/[a-z][a-z0-9+#.]*[a-z0-9+#]/gu) ?? []);
  const names = [...plain.matchAll(LATIN)].filter((match) => {
    const word = match[0].toLowerCase();
    return !known.has(word) && !LETTER_WORDS.has(word) && isName(match[0], plain, match.index);
  }).map((match) => match[0]);
  return [...new Set([...figures, ...names])].slice(0, 12);
}

/** Every Latin word in a Chinese text is one; in English only a word with capitals inside a sentence. */
function isName(word: string, text: string, index: number): boolean {
  if (/\p{Script=Han}/u.test(text)) return true;
  if (/[A-Z]/u.test(word.slice(1)) || /[\d+#]/u.test(word)) return true;
  return /[A-Z]/u.test(word[0]!) && /[\p{L}\p{N},]\s+$/u.test(text.slice(Math.max(0, index - 4), index));
}

/** "[到岗时间]" or "XX": a part the user still has to fill in. */
export function unfilledParts(text: string): string[] {
  const found = text.match(/\[[^\]\n]{1,20}\]|【[^】\n]{0,8}(?:填|姓名|公司|岗位|职位)[^】\n]{0,8}】|(?<![A-Za-z])X{2,}(?![A-Za-z])|某某/gu);
  return [...new Set(found ?? [])];
}

/** The sources a text really speaks of: those the writer named, or those whose names stand in it. */
export function usedSources(text: string, facts: ApplyFacts, named: readonly string[]): ApplySource[] {
  const byId = facts.sources.filter((source) => named.includes(source.id));
  const used = byId.length ? byId : facts.sources.filter((source) =>
    source.title.split(" · ").some((part) => part.length >= 2 && text.includes(part)));
  return used.map(({ id, title }) => ({ id, title }));
}
