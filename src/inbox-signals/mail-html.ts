import { decodeHtmlEntities } from "../net/html-entities.js";
import { boundedMailText } from "./mail-text.js";

const LINE_BREAK_TAG = /^(?:br|\/(?:p|div|li|tr|h[1-6]))$/u;
const TAG_NAME = /^\/?[a-z][a-z0-9:-]*/iu;
const VOID_TAG = /^(?:br|img|input|hr|meta|link|col|area|base|wbr|source)$/u;
/** Text nobody sees in the mail: the preview line of a newsletter, or words meant for a program. */
const HIDDEN = /\sstyle\s*=\s*(?:"[^"]*?|'[^']*?)(?:display\s*:\s*none|visibility\s*:\s*hidden)|\shidden(?=[\s>=/]|$)/iu;
const HREF = /\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/iu;
const MAX_LINK_CHARS = 800;
const MAX_ALL_LINKS_CHARS = 8_000;

/**
 * Text of an HTML mail body, in one forward pass. Any sender can put 400 KB of unclosed
 * `<` into a mail, and a pattern that rescans the rest of the body from each of them
 * blocked the main process for seconds. Entities are decoded after the tags are gone, so
 * `&lt;b&gt;` stays readable text. The address behind "Join the meeting" follows it in `<>`.
 */
export function htmlToPlainText(value: string): string {
  const visible = readableText(stripTags(value, true));
  return visible || readableText(stripTags(value, false));
}

function readableText(value: string): string {
  return boundedMailText(decodeHtmlEntities(value)
    .replace(/\r\n?/gu, "\n")
    .replace(/[\u034f\u200b-\u200d\u2060\ufeff]/gu, "")
    .replace(/[ \t\u00a0\u2002\u2003\u2009]+/gu, " ")
    .replace(/ ?\n ?/gu, "\n")
    .replace(/\n{3,}/gu, "\n\n"));
}

function stripTags(html: string, dropHidden: boolean): string {
  const parts: string[] = [];
  /** Closing patterns that found nothing: a later search from further on finds nothing either. */
  const exhausted = new Set<string>();
  const skipTo = (marker: string, pattern: RegExp, from: number): number => {
    if (exhausted.has(marker)) return -1;
    pattern.lastIndex = from;
    const match = pattern.exec(html);
    if (!match) exhausted.add(marker);
    return match ? match.index : -1;
  };
  let link: { address: string; part: number } | null = null;
  let linkBudget = MAX_ALL_LINKS_CHARS;
  let from = 0;
  for (;;) {
    const lt = html.indexOf("<", from);
    if (lt < 0) break;
    if (!/[a-z/!?]/iu.test(html.charAt(lt + 1))) { // "salary < 30k" is text, not a tag
      parts.push(html.slice(from, lt + 1));
      from = lt + 1;
      continue;
    }
    const comment = html.startsWith("<!--", lt) ? skipTo("-->", /-->/gu, lt + 2) : -1;
    const gt = comment >= 0 ? comment + 2 : html.indexOf(">", lt + 1);
    if (gt < 0) break; // no tag can end any more: the rest is text
    const name = TAG_NAME.exec(html.slice(lt + 1, Math.min(gt, lt + 32)))?.[0].toLowerCase() ?? "";
    parts.push(html.slice(from, lt));
    if (name === "/a" && link) {
      const written = linkText(link.address, parts.slice(link.part).join(""), linkBudget);
      linkBudget -= written.length;
      parts.push(written);
      link = null;
    }
    parts.push(LINE_BREAK_TAG.test(name) ? "\n" : " ");
    from = gt + 1;
    const tag = html.slice(lt, Math.min(gt + 1, lt + 4_000));
    if (name === "a") link = { address: hrefOf(tag), part: parts.length };
    if (name === "script" || name === "style") {
      const close = skipTo(name, name === "script" ? /<\/script(?=[\s/>])/giu : /<\/style(?=[\s/>])/giu, from);
      if (close >= 0) from = close;
    } else if (dropHidden && name && !name.startsWith("/") && !VOID_TAG.test(name) && HIDDEN.test(tag) &&
        !exhausted.has(`hidden ${name}`)) {
      const close = closingTag(html, name, from);
      if (close >= 0) from = close; else exhausted.add(`hidden ${name}`);
    }
  }
  parts.push(html.slice(from));
  return parts.join("");
}

/** Where the element that just opened is closed again, past elements of the same name inside it. */
function closingTag(html: string, name: string, from: number): number {
  const tags = new RegExp(`<(/?)${name}(?=[\\s/>])`, "giu");
  tags.lastIndex = from;
  let open = 1;
  for (let match = tags.exec(html); match; match = tags.exec(html)) {
    open += match[1] ? -1 : 1;
    if (open === 0) return match.index;
  }
  return -1;
}

function hrefOf(tag: string): string {
  const match = HREF.exec(tag);
  const address = decodeHtmlEntities(match?.[1] ?? match?.[2] ?? match?.[3] ?? "").trim();
  return /^https?:\/\/\S+$/iu.test(address) && address.length <= MAX_LINK_CHARS ? address : "";
}

function linkText(address: string, shown: string, budget: number): string {
  const words = decodeHtmlEntities(shown).replace(/\s+/gu, "");
  const bare = (value: string): string => value.replace(/^https?:\/\//iu, "").replace(/\/$/u, "").toLowerCase();
  if (!address || !words || bare(words).includes(bare(address))) return "";
  const written = ` <${address.replace(/&/gu, "&amp;").replace(/</gu, "&lt;")}>`;
  return written.length <= budget ? written : "";
}
