import { decodeHtmlEntities } from "../net/html-entities.js";
import { htmlToLines } from "../net/html-page.js";

/** BrowserLeadStore keeps at most this much of a description. */
const MAX_DESCRIPTION_CHARS = 100_000;

/**
 * Undo one level of HTML entity escaping (Greenhouse returns `content` escaped, e.g.
 * "&lt;p&gt;"). A double-escaped "&amp;lt;" stays a single entity for plainText().
 */
export function decodeHtmlEntitiesOnce(value: unknown): string {
  return decodeHtmlEntities(String(value ?? ""));
}

/** One line per paragraph and list item, read the same way as a job page (see src/net). */
export function plainText(value: unknown): string {
  return htmlToLines(String(value ?? ""), MAX_DESCRIPTION_CHARS);
}
