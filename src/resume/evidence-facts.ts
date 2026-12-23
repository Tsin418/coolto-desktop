import type { EvidenceRange } from "./evidence-ranges.js";
import { isCitation, isDatedRecord, standsAlone } from "./evidence-records.js";
import { ABBREVIATIONS, CLOSING, cutLongSentence, textWidth, trimmed } from "./evidence-sentences.js";

const MAX_ENTRY_WIDTH = 720;
const MORE_ABBREVIATIONS = new Set([
  "al", "vol", "pp", "eds", "eq", "ca", "cf", "incl", "excl", "est", "ave", "blvd", "mt", "ft", "tel", "ext", "cert",
  "rev", "proc", "conf", "symp", "int", "intl", "natl", "acad", "assoc", "soc", "sci", "phys", "chem", "biol", "eng",
  "jan", "feb", "mar", "apr", "jun", "jul", "aug", "sep", "sept", "oct", "nov", "dec", "gen", "col", "sgt", "capt",
  "bros", "plc", "s.a", "a.m", "p.m", "e.u", "b.a", "m.a", "b.s", "m.s", "m.d", "ll.m", "d.phil", "m.phil", "b.eng",
  "m.eng", "dipl", "ing", "z.b", "v", "ver",
]);
const PAIRS: Readonly<Record<string, string>> = {
  "《": "》", "“": "”", "「": "」", "『": "』", "（": "）", "(": ")", "【": "】", "[": "]",
};

/**
 * One line of the user's text is one fact unless it really holds several sentences. Its evidence
 * ids name these ranges, so drafts written with `splitEvidenceSentences` keep that function.
 */
export function splitEvidenceFacts(content: string): EvidenceRange[] {
  const ranges: EvidenceRange[] = [];
  let start = 0;
  for (const line of content.split("\n")) {
    ranges.push(...lineFacts(content, start, start + line.length));
    start += line.length + 1;
  }
  return ranges;
}

function lineFacts(content: string, from: number, to: number): EvidenceRange[] {
  const line = content.slice(from, to);
  if ((isCitation(line) || isDatedRecord(line)) && textWidth(content, from, to) <= MAX_ENTRY_WIDTH) return trimmed(content, from, to);
  const ranges: EvidenceRange[] = [];
  const text = (start: number, end: number): string => content.slice(start, end).trim();
  let start = from;
  let end = from;
  // Whether a part of the current fact already says something by itself.
  let complete = false;
  for (const next of [...sentenceEnds(line).map((offset) => from + offset), to]) {
    const piece = text(end, next);
    // "2." before the second entry of a list written in one line.
    const numbering = /^[(（]?\d{1,2}[.)）]$/u.test(piece);
    if (end > start && piece && (numbering || (complete && standsAlone(piece)))) {
      ranges.push(...cutLongSentence(content, start, end));
      start = end;
      complete = false;
    }
    end = next;
    if (numbering) start = next;
    else complete ||= standsAlone(piece);
  }
  return [...ranges, ...cutLongSentence(content, start, end)];
}

/** Possible ends of a sentence: never within a title, quotation or bracket, name, number or abbreviation. */
function sentenceEnds(line: string): number[] {
  const ends: number[] = [];
  let closesAt = -1;
  for (let index = 0; index < line.length; index += 1) {
    const close = index > closesAt ? PAIRS[line[index]!] : undefined;
    if (close) closesAt = Math.max(closesAt, line.indexOf(close, index + 1));
    if (!/[。！？.!?]/u.test(line[index]!)) continue;
    let end = index + 1;
    while (CLOSING.test(line[end] ?? "")) end += 1;
    if (end <= closesAt || !endsSentence(line, index, end)) continue;
    ends.push(end);
    index = end - 1;
  }
  return ends;
}

function endsSentence(line: string, index: number, end: number): boolean {
  const rest = line.slice(end);
  const quoted = end > index + 1;
  if (/^\s*[，,、；;：:]/u.test(rest) || (quoted && /^\p{Script=Han}/u.test(rest))) return false;
  const character = line[index]!;
  if (/[。！？]/u.test(character)) return true;
  if (/^\s+\p{Ll}/u.test(rest) || /^[^\s\p{Script=Han}]/u.test(rest)) return false;
  if (character !== ".") return true;
  const before = line.slice(0, index);
  if (/(?<![\p{L}\p{N}])v\d+$/iu.test(before) && /^\s+\d/u.test(rest)) return false;
  const word = /[\p{L}.]+$/u.exec(before.slice(-12))?.[0].toLowerCase() ?? "";
  return !(rest.trim() && !quoted &&
    (ABBREVIATIONS.has(word) || MORE_ABBREVIATIONS.has(word) || /^\p{L}$/u.test(word)));
}
