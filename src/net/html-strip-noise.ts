/**
 * Takes out what no reader of a page looks at: scripts, styles, drawings, comments and pictures
 * written into the address of a tag. On most recruiting pages that is nine tenths of the bytes.
 * One pass that never looks at a character twice, as the page may be built to stall the app.
 */
import { isUnread, readTag } from "./html-tag-kinds.js";

const NOISE = /<(?:!--|(?:script|style|noscript|template|svg|select|textarea|datalist|object|video|audio|title)\b)/giu;
const PICTURE = /(["'])data:/giu;
const MIN_PICTURE = 200;

export function stripHtmlNoise(html: string): string {
  return withoutPictures(withoutUnread(html));
}

/** The empty element stays: it keeps the words beside it apart, and says that the page has scripts. */
function withoutUnread(html: string): string {
  const parts: string[] = [];
  const endless = new Set<string>();
  const noMoreEnds = { value: false };
  let kept = 0;
  NOISE.lastIndex = 0;
  for (let found = NOISE.exec(html); found; found = NOISE.exec(html)) {
    const at = found.index;
    if (found[0] === "<!--") {
      const end = html.indexOf("-->", at + 4);
      if (end < 0) break;
      parts.push(html.slice(kept, at));
      kept = NOISE.lastIndex = end + 3;
      continue;
    }
    const tag = readTag(html, at, noMoreEnds);
    if (!tag) break;
    NOISE.lastIndex = tag.end;
    if (endless.has(tag.name)) continue;
    const closing = new RegExp(`</${tag.name}\\s*>`, "giu");
    closing.lastIndex = tag.end;
    const end = closing.exec(html);
    if (!end) { endless.add(tag.name); continue; }
    NOISE.lastIndex = end.index + end[0].length;
    const read = !isUnread(tag.name) || (tag.name === "script" && /ld\+json/iu.test(tag.attributes.type ?? ""));
    if (read) continue;
    parts.push(html.slice(kept, at), `<${tag.name}>`);
    kept = end.index;
  }
  parts.push(html.slice(kept));
  return parts.join("");
}

function withoutPictures(html: string): string {
  const parts: string[] = [];
  let kept = 0;
  PICTURE.lastIndex = 0;
  for (let found = PICTURE.exec(html); found; found = PICTURE.exec(html)) {
    const from = found.index + 1;
    const end = html.indexOf(found[1]!, from);
    if (end < 0) break;
    PICTURE.lastIndex = end + 1;
    if (end - from < MIN_PICTURE) continue;
    parts.push(html.slice(kept, from));
    kept = end;
  }
  parts.push(html.slice(kept));
  return parts.join("");
}
