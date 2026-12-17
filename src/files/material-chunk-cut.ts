const BREAK_CHARS = new Set(["。", "！", "？", ".", "!", "?", "\n"]);
const NUMBER_JOINERS = new Set([",", "."]);

/**
 * Splits one over-long paragraph into pieces of at most `max` UTF-16 units.
 * Each cut prefers the last line/sentence break, then the last whitespace, in
 * the second half of the window; it never lands inside a number such as
 * "12,345.67" or inside a surrogate pair. Pieces concatenate back to `text`.
 */
export function splitLongParagraph(text: string, max: number): string[] {
  const pieces: string[] = [];
  let start = 0;
  while (text.length - start > max) {
    const end = cutPosition(text, start, start + max);
    pieces.push(text.slice(start, end));
    start = end;
  }
  if (start < text.length) pieces.push(text.slice(start));
  return pieces;
}

function cutPosition(text: string, start: number, limit: number): number {
  const floor = start + Math.max(1, Math.floor((limit - start) / 2));
  for (let cut = limit; cut > floor; cut -= 1) {
    if (isSentenceBreak(text, cut - 1) && isSafeCut(text, cut)) return cut;
  }
  for (let cut = limit; cut > floor; cut -= 1) {
    if (/\s/u.test(text[cut - 1]!) && isSafeCut(text, cut)) return cut;
  }
  for (let cut = limit; cut > start; cut -= 1) {
    if (isSafeCut(text, cut)) return cut;
  }
  // No safe boundary at all (e.g. one huge digit run): still make progress,
  // but never leave half of a surrogate pair behind.
  return splitsSurrogatePair(text, limit) && limit - 1 > start ? limit - 1 : limit;
}

function isSentenceBreak(text: string, index: number): boolean {
  const char = text[index]!;
  if (!BREAK_CHARS.has(char)) return false;
  // "3.5" or "1,234.56": a dot between digits is part of a number.
  return char !== "." || !(isDigit(text[index - 1]) && isDigit(text[index + 1]));
}

function isSafeCut(text: string, cut: number): boolean {
  if (splitsSurrogatePair(text, cut)) return false;
  const before = text[cut - 1];
  const after = text[cut];
  if (isDigit(before) && isDigit(after)) return false;
  if (before !== undefined && NUMBER_JOINERS.has(before) && isDigit(text[cut - 2]) && isDigit(after)) {
    return false;
  }
  if (after !== undefined && NUMBER_JOINERS.has(after) && isDigit(before) && isDigit(text[cut + 1])) {
    return false;
  }
  return true;
}

function splitsSurrogatePair(text: string, cut: number): boolean {
  const high = text.charCodeAt(cut - 1);
  const low = text.charCodeAt(cut);
  return high >= 0xd800 && high <= 0xdbff && low >= 0xdc00 && low <= 0xdfff;
}

function isDigit(char: string | undefined): boolean {
  return char !== undefined && /\p{Nd}/u.test(char);
}
