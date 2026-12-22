import { decodeHtmlEntities } from "./html-entities.js";
import { replaceElements, replaceTags } from "./html-tag-scan.js";

export { decodeHtmlEntities } from "./html-entities.js";

const MAX_VISIBLE_CHARS = 50_000;
const HIDDEN_BLOCKS = ["script", "style", "noscript"] as const;

/** Linear scans (see html-tag-scan.ts): a page of unclosed `<` must not stall the main process. */
export function htmlToVisibleText(html: string, maxChars = MAX_VISIBLE_CHARS): string {
  const withoutBlocks = HIDDEN_BLOCKS.reduce((text, tag) => replaceElements(text, tag, " "), html);
  const text = decodeHtmlEntities(replaceTags(withoutBlocks, " "))
    .replace(/\s+/gu, " ")
    .trim();
  return text.length <= maxChars ? text : Array.from(text).slice(0, maxChars).join("");
}
