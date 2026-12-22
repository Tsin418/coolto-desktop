/** Chinese characters and the punctuation written without spaces around it. */
const CJK = /[\p{Script=Han}\u3000-\u303f\uff00-\uffef]/u;
const CLOSING = /^[,.;:!?%)\]]/u;
const OPENING = /[([]$/u;

interface Word { text: string; left: number; right: number; height: number }

/**
 * The recognized text of one page. The engine separates Chinese characters like words, so the
 * text is put together again from its word boxes: only a gap wider than a character stays a space.
 */
export function ocrTextFromTsv(tsv: unknown): string {
  if (typeof tsv !== "string") return "";
  const paragraphs = new Map<string, Map<string, Word[]>>();
  for (const row of tsv.split(/\r?\n/u)) {
    const [level, page, block, paragraph, line, , left, , width, height, , ...rest] = row.split("\t");
    const text = rest.join("\t").trim();
    if (level !== "5" || !text) continue;
    const key = `${page}/${block}/${paragraph}`;
    const lines = paragraphs.get(key) ?? new Map<string, Word[]>();
    paragraphs.set(key, lines);
    const words = lines.get(line!) ?? [];
    lines.set(line!, words);
    words.push({ text, left: Number(left), right: Number(left) + Number(width), height: Number(height) });
  }
  return [...paragraphs.values()]
    .map((lines) => [...lines.values()].map(joinWords).join("\n"))
    .join("\n\n");
}

function joinWords(words: readonly Word[]): string {
  return words.reduce((line, word, index) => {
    const before = words[index - 1];
    return before ? `${line}${touches(before, word) ? "" : " "}${word.text}` : word.text;
  }, "");
}

function touches(before: Word, word: Word): boolean {
  if (word.left - before.right > Math.max(before.height, word.height)) return false;
  const cjkBefore = CJK.test(before.text.slice(-1));
  const cjkAfter = CJK.test(word.text.slice(0, 1));
  return (cjkBefore && cjkAfter)
    || (cjkBefore && (CLOSING.test(word.text) || /^[([]/u.test(word.text)))
    || (cjkAfter && OPENING.test(before.text));
}
