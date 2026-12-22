import { decodeHtmlEntities } from "../net/html-entities.js";

export function boundedMailText(value: string, max = 20_000): string {
  return value.replace(/\u0000/gu, "").replace(/\r\n?/gu, "\n").trim().slice(0, max);
}

/** A signal needs a sender and a subject; a header can be missing, empty or only spaces. */
export function mailSender(value: unknown): string {
  return typeof value === "string" && value.trim() ? value : "unknown";
}

export function mailSubject(value: unknown): string {
  return typeof value === "string" && value.trim() ? value : "(no subject)";
}

const LINE_BREAK_TAG = /^(?:br|\/(?:p|div|li|tr|h[1-6]))$/u;
const TAG_NAME = /^\/?[a-z][a-z0-9:-]*/iu;

/**
 * Text of an HTML mail body, in one forward pass. Any sender can put 400 KB of unclosed
 * `<` into a mail, and a pattern that rescans the rest of the body from each of them
 * blocked the main process for seconds. Entities are decoded after the tags are gone, so
 * `&lt;b&gt;` stays readable text.
 */
export function htmlToPlainText(value: string): string {
  const text = decodeHtmlEntities(stripTags(value))
    .replace(/\r\n?/gu, "\n")
    .replace(/[ \t\u00a0\u2002\u2003\u2009]+/gu, " ")
    .replace(/ ?\n ?/gu, "\n")
    .replace(/\n{3,}/gu, "\n\n");
  return boundedMailText(text);
}

function stripTags(html: string): string {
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
    parts.push(html.slice(from, lt), LINE_BREAK_TAG.test(name) ? "\n" : " ");
    from = gt + 1;
    if (name === "script" || name === "style") {
      const close = skipTo(name, name === "script" ? /<\/script(?=[\s/>])/giu : /<\/style(?=[\s/>])/giu, from);
      if (close >= 0) from = close;
    }
  }
  parts.push(html.slice(from));
  return parts.join("");
}
