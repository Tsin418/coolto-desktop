/** Checks a written text against what it may say: the way resumes check their figures, for a text the user sends. */
import { extractEvidenceNumbers } from "../resume/evidence-numbers.js";
import type { ApplyFacts } from "./apply-facts.js";
import type { ApplySource } from "./apply-types.js";

/** Chinese is written without spaces, so a name may touch it: "熟悉Redis和Kafka". */
const LATIN = /(?<![\p{Script=Latin}\p{N}@./_-])[A-Za-z][A-Za-z0-9+#.]*[A-Za-z0-9+#](?![\p{Script=Latin}\p{N}@_-])/gu;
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

/** The sources a text really speaks of: those the writer named, or those whose names stand in it. */
export function usedSources(text: string, facts: ApplyFacts, named: readonly string[]): ApplySource[] {
  const byId = facts.sources.filter((source) => named.includes(source.id));
  const used = byId.length ? byId : facts.sources.filter((source) =>
    source.title.split(" · ").some((part) => part.length >= 2 && text.includes(part)));
  return used.map(({ id, title }) => ({ id, title }));
}
