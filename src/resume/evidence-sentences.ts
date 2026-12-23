import type { EvidenceRange } from "./evidence-ranges.js";

/** 180 Chinese characters. Latin letters are half as wide, so an English fact may have 360. */
const MAX_WIDTH = 360;
const MIN_WIDTH = 120;
const MIN_CHARS = 4;
/** English sentences longer than this are cut between statements that can each stand alone. */
const STATEMENTS_WIDTH = 180;
const MIN_STATEMENT = 60;
const STATEMENT = /^\s+(?:and\s+)?(?:\p{Ll}{3,}ed|built|led|wrote|ran|cut|grew|drove|won|held|taught|sold)\b/u;
export const CLOSING = /[)\]"'”’」』）》]/u;
export const ABBREVIATIONS = new Set([
  "e.g", "i.e", "vs", "approx", "inc", "ltd", "co", "corp", "dept", "univ", "dr", "mr", "mrs", "ms",
  "prof", "st", "jr", "sr", "no", "fig", "ph.d", "m.sc", "b.sc", "u.s", "u.k",
]);

/** The cuts of "sentences-v2" drafts. Facts are whole sentences. Only one that is too long is cut, and then where a clause ends. */
export function splitEvidenceSentences(content: string): EvidenceRange[] {
  const ranges: EvidenceRange[] = [];
  let start = 0;
  for (let index = 0; index < content.length; index += 1) {
    if (!endsSentence(content, index)) continue;
    let end = index + 1;
    if (content[index] === "\n") end = index;
    else while (CLOSING.test(content[end] ?? "")) end += 1;
    ranges.push(...cutLongSentence(content, start, end));
    start = Math.max(end, index + 1);
    index = start - 1;
  }
  ranges.push(...cutLongSentence(content, start, content.length));
  return ranges;
}

function endsSentence(content: string, index: number): boolean {
  const character = content[index]!;
  if (/[\n。！？]/u.test(character)) return true;
  if (!/[.!?]/u.test(character)) return false;
  const rest = content.slice(index + 1);
  // A full stop inside a word: Node.js, example.com, 3.2, v2.1.
  if (/^[^\s\p{Script=Han}。，；、)\]"'”’」』）》]/u.test(rest)) return false;
  if (character !== ".") return true;
  if (/^[ \t]+\p{Ll}/u.test(rest)) return false;
  const word = /[\p{L}.]+$/u.exec(content.slice(Math.max(0, index - 12), index))?.[0].toLowerCase() ?? "";
  return !(/^[ \t]+\S/u.test(rest) && (ABBREVIATIONS.has(word) || /^\p{L}$/u.test(word)));
}

export function cutLongSentence(content: string, from: number, to: number): EvidenceRange[] {
  const ranges: EvidenceRange[] = [];
  let start = from;
  let left = textWidth(content, from, to);
  while (left > STATEMENTS_WIDTH) {
    const cut = statementEnd(content, start, to) ??
      (left > MAX_WIDTH ? clauseEnd(content, start, to, left) : undefined);
    if (cut === undefined) break;
    ranges.push(...trimmed(content, start, cut));
    left -= textWidth(content, start, cut);
    // "and delivered …" stands alone without its "and".
    start = cut + (STATEMENT.test(content.slice(cut, cut + 40))
      ? /^\s+(?:and\s+)?/u.exec(content.slice(cut))![0].length : 0);
  }
  return [...ranges, ...trimmed(content, start, to)];
}

/**
 * "Analyzed …, mapped …, and delivered …": the last comma that still fits, or the next one. Parts of
 * a list are short, so "payments, distributed tracing" is not taken for a new statement.
 */
function statementEnd(content: string, start: number, to: number): number | undefined {
  const parts = content.slice(start, to).split(/(?<=[,;])(?=\s)/u);
  let cut: number | undefined;
  let end = start;
  for (let index = 0; index < parts.length - 1; index += 1) {
    const part = parts[index]!;
    const next = parts[index + 1]!;
    end += part.length;
    if (part.length < MIN_STATEMENT || next.length < MIN_STATEMENT ||
      !(part.endsWith(";") || STATEMENT.test(next))) continue;
    if (end - start > STATEMENTS_WIDTH) return cut ?? end;
    cut = end;
  }
  return cut;
}

/** The last clause end that still fits, else the next one; without any, text twice as long is cut at a space. */
function clauseEnd(content: string, start: number, to: number, total: number): number | undefined {
  let fits: number | undefined;
  let space: number | undefined;
  let used = 0;
  for (let index = start; index < to; index += 1) {
    used += charWidth(content[index]!);
    if (total - used < MIN_WIDTH) break;
    if (used > MAX_WIDTH && fits !== undefined) return fits;
    if (used >= MIN_WIDTH && endsClause(content, index)) {
      if (used > MAX_WIDTH) return index + 1;
      fits = index + 1;
    }
    if (used <= MAX_WIDTH * 2 && /\s/u.test(content[index]!)) space = index + 1;
    if (used > MAX_WIDTH * 2) return space ?? index;
  }
  return fits;
}

/** An English comma may stand in a list or a number, so it counts only before a new clause. */
function endsClause(content: string, index: number): boolean {
  const character = content[index]!;
  if (/[，；;]/u.test(character)) return true;
  const rest = content.slice(index + 1, index + 32);
  return character === "," &&
    /^\s+(?:which|while|where|whereas|but|so|then|resulting|(?:and\s+)?\p{Ll}{3,}(?:ing|ed)\b)/u.test(rest);
}

export function trimmed(content: string, from: number, to: number): EvidenceRange[] {
  const raw = content.slice(from, to);
  const start = from + raw.length - raw.trimStart().length;
  const end = to - (raw.length - raw.trimEnd().length);
  return end - start < MIN_CHARS ? [] : [{ start, end, text: content.slice(start, end) }];
}

export function textWidth(content: string, start: number, end: number): number {
  let total = 0;
  for (let index = start; index < end; index += 1) total += charWidth(content[index]!);
  return total;
}

function charWidth(character: string): number {
  return character >= "\u2E80" ? 2 : 1;
}
