import { replaceElements, replaceTags } from "./html-tag-scan.js";

const MAX_VISIBLE_CHARS = 50_000;
const HIDDEN_BLOCKS = ["script", "style", "noscript"] as const;

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  nbsp: " ",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: "\"",
  apos: "'",
};

/** Linear scans (see html-tag-scan.ts): a page of unclosed `<` must not stall the main process. */
export function htmlToVisibleText(html: string, maxChars = MAX_VISIBLE_CHARS): string {
  const withoutBlocks = HIDDEN_BLOCKS.reduce((text, tag) => replaceElements(text, tag, " "), html);
  const text = decodeHtmlEntities(replaceTags(withoutBlocks, " "))
    .replace(/\s+/gu, " ")
    .trim();
  return text.length <= maxChars ? text : Array.from(text).slice(0, maxChars).join("");
}

/** Single pass, so `&amp;lt;` stays the literal text `&lt;`. */
export function decodeHtmlEntities(text: string): string {
  return text.replace(/&(#[xX][0-9a-fA-F]{1,6}|#[0-9]{1,7}|[A-Za-z]+);/gu, (whole, body: string) => {
    if (body.startsWith("#")) {
      const hex = body[1] === "x" || body[1] === "X";
      return codePointText(Number.parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10)) ?? whole;
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? whole;
  });
}

function codePointText(value: number): string | undefined {
  if (!Number.isInteger(value) || value <= 0 || value > 0x10ffff) return undefined;
  if (value >= 0xd800 && value <= 0xdfff) return undefined;
  return value === 0xa0 ? " " : String.fromCodePoint(value);
}
