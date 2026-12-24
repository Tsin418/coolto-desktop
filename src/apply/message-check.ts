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

/** Figures, names and employers in the text that none of the user's sources holds. A figure of the posting is not theirs either. */
export function unsupportedClaims(text: string, facts: ApplyFacts): string[] {
  const { job } = facts;
  const own = [
    ...facts.sources.map((source) => `${source.title}\n${source.text}`), facts.name, facts.phone, facts.email,
    facts.years === null ? "" : `${facts.years} 年`, job.title, job.company, job.url, job.location,
    ...Object.values(facts.delivery).filter((value) => value !== null),
  ].join("\n");
  const numbers = new Set(extractEvidenceNumbers(own));
  const plain = text.replaceAll(job.url || "\0", " ");
  const figures = extractEvidenceNumbers(plain).filter((value) => !numbers.has(value)).map((value) => asWritten(value, plain));
  const known = new Set(`${own}\n${job.text}`.toLowerCase().match(/[a-z][a-z0-9+#.]*[a-z0-9+#]/gu) ?? []);
  const names = [...plain.matchAll(LATIN)].filter((match) => {
    const word = match[0].toLowerCase();
    return !known.has(word) && !LETTER_WORDS.has(word) && isName(match[0], plain, match.index);
  }).map((match) => match[0]);
  const places = [
    ...workplaces(plain).filter((name) => !own.includes(name)),
    ...institutions(plain).filter((name) => !own.includes(name) && !job.text.includes(name)),
  ];
  return [...new Set([...figures, ...names, ...places])].slice(0, 12);
}

const WRITTEN = /(?:\d[\d,.]*\d|\d|[零一二两三四五六七八九十百千万亿]+|[a-z]+(?:-[a-z]+)?)(?:\s*[万亿千百]|\s*[kw](?![a-z])|[\s-]+(?:hundred|thousand|million|billion))*/giu;

/** Figures are compared as plain numbers, "30 万" as 300000. The user has to find them in the text. */
function asWritten(value: string, text: string): string {
  for (const { 0: words, index } of text.matchAll(WRITTEN)) {
    // "五" is a number only before its unit.
    for (const written of [words, `${words}${text[index + words.length] ?? ""}`]) {
      if (extractEvidenceNumbers(written).includes(value)) return written;
    }
  }
  return value;
}

/** Where somebody says they worked or studied: "曾在腾讯担任…", "毕业于清华大学". Other wordings are not judged. */
const WORKED_AT = /(?:就职于|任职于|供职于|(?:曾经?|目前|现在|此前|之前)在)([\p{Script=Han}\w·()（）]{2,20}?)(?:担任|任职|任|工作|实习)/gu;
const NAMED_PLACE = /(\p{Script=Han}{2,10})(大学|学院(?!路)|银行|集团|有限公司)/gu;
const NOT_A_PLACE = /我|您|贵|该|这|那|负责|期间|方面|方向|团队|部门|项目|行业|领域|公司内|互联网|岗位|[一几两]家|找|准备/u;

function workplaces(text: string): string[] {
  return [...text.matchAll(WORKED_AT)].map((match) => match[1]!).filter((name) => !NOT_A_PLACE.test(name));
}

function institutions(text: string): string[] {
  return [...text.matchAll(NAMED_PLACE)].flatMap(([, before, kind]) => {
    // The words before the name have no space to tell them apart.
    const name = before!.split(/[在于是从到自和与及的向为对过]/u).at(-1)!;
    return name.length >= 2 && !NOT_A_PLACE.test(name) ? [`${name}${kind}`] : [];
  });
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
