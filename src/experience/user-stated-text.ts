const LINE_BREAK = /[\r\n\u2028\u2029]/u;
const IGNORED = /[\s\u200b-\u200d\u2060\ufeff]/u;
const WORD = /[a-z0-9]/u;
const NUMBER = /[\d零〇一二两三四五六七八九十百千万亿]/u;
const CLAUSE_END = /[,.;!?。!?;、]/u;
/** "不仅/非常/未来…" contain a negation character but do not negate what follows. */
const NOT_NEGATING = /不仅|不但|不只|不断|不同|不少|非常|无人|无线|未来/gu;
const NEGATION = /[不没沒未无無非勿]|\b(?:not|never|no|without|cannot)\b|n't\b/u;

interface FoldedText {
  value: string;
  /** Positions in `value` that a line break came right before. */
  lineStarts: ReadonlySet<number>;
}

/**
 * Host check behind "the user said so": returns the facts that are NOT the user's own words.
 * Width, case, line breaks and spacing may differ; the wording may not. A piece cut out of a
 * number ("20 人" from "120 人") or out of a denial ("负责预算" from "没有负责预算") is not a match.
 */
export function factsNotStatedByUser(
  facts: readonly string[],
  userText: string | undefined,
): string[] {
  const said = fold(userText ?? "");
  return facts.filter((fact) => !isStated(fold(trimMarks(fact)).value, said));
}

function isStated(fact: string, said: FoldedText): boolean {
  if (!fact) return false;
  for (let at = said.value.indexOf(fact); at >= 0; at = said.value.indexOf(fact, at + 1)) {
    if (!cutsNumber(said.value, at, fact) && !dropsDenial(said, at)) return true;
  }
  return false;
}

function fold(text: string): FoldedText {
  const lineStarts = new Set<number>();
  let value = "";
  let gap = false;
  const source = text.normalize("NFKC").toLowerCase()
    .replace(/[“”„]/gu, "\"").replace(/[‘’]/gu, "'").replace(/[–—‑−]/gu, "-");
  for (const char of source) {
    if (LINE_BREAK.test(char)) lineStarts.add(value.length);
    if (IGNORED.test(char)) { gap = true; continue; }
    // A space only matters between two latin words or numbers ("led 20 people").
    if (gap && WORD.test(char) && WORD.test(value.at(-1) ?? "")) {
      const startsLine = lineStarts.has(value.length);
      value += " ";
      if (startsLine) lineStarts.add(value.length);
    }
    gap = false;
    value += char;
  }
  return { value, lineStarts };
}

/** List markers and closing punctuation the model may add or drop around an excerpt. */
function trimMarks(fact: string): string {
  return fact.trim()
    .replace(/^(?:[-•·*]\s+|[•·、，,。；;]\s*)+/u, "")
    .replace(/[\s。．.；;，,、!！]+$/u, "");
}

function cutsNumber(said: string, at: number, fact: string): boolean {
  const end = at + fact.length;
  if (NUMBER.test(fact[0]!) && continuesNumber(said, at - 1, -1)) return true;
  if (WORD.test(fact[0]!) && WORD.test(said[at - 1] ?? "")) return true;
  const last = fact.at(-1)!;
  if (WORD.test(last) && WORD.test(said[end] ?? "")) return true;
  // "提升 3" out of "提升 3 倍" loses the unit that gives the number its meaning.
  if (/\d/u.test(last) && /[%‰\p{L}]/u.test(said[end] ?? "")) return true;
  return NUMBER.test(last) && continuesNumber(said, end, 1);
}

function continuesNumber(said: string, index: number, step: 1 | -1): boolean {
  const next = said[index] ?? "";
  if (NUMBER.test(next)) return true;
  return (next === "." || next === ",") && /\d/u.test(said[index + step] ?? "");
}

function dropsDenial(said: FoldedText, at: number): boolean {
  let start = at;
  while (start > 0 && !said.lineStarts.has(start) && !CLAUSE_END.test(said.value[start - 1]!)) {
    start -= 1;
  }
  return NEGATION.test(said.value.slice(start, at).replace(NOT_NEGATING, ""));
}
