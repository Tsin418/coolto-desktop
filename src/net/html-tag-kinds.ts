/** What a tag means for the text of a page: a new line, a table cell, content nobody reads, or chrome of the site. */
const BLOCKS = new Set((
  "address article aside blockquote body br center dd details dialog dir div dl dt fieldset figcaption figure " +
  "footer form h1 h2 h3 h4 h5 h6 header hr html iframe legend li main menu nav ol option p pre section " +
  "summary table tbody tfoot thead tr ul"
).split(" "));
const UNREAD = new Set(["script", "style", "noscript", "template", "svg", "select", "textarea", "datalist", "object", "video", "audio"]);
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const CHROME_TAGS = new Set(["nav", "footer", "aside", "dialog"]);
const CHROME_ROLES = /^(?:navigation|contentinfo|dialog|alertdialog|search|menu|menubar|complementary)$/iu;
const CHROME_NAMES = /(?:^|[\s_-])(?:cookies?|consent|gdpr|onetrust|modal|popup|dialog|toast|tooltip|crumbs?|breadcrumbs?|navbar|topnav|footer|related|similar|recommend(?:ed|ation|ations)?)(?:$|[\s_-])/iu;
/** These hold the page itself, whatever a script has written into their class. */
const NEVER_CHROME = new Set(["html", "body", "main", "article", "h1"]);
const ATTRIBUTE = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/gu;
const MAX_ATTRIBUTE_CHARS = 20_000;

export type HtmlAttributes = Readonly<Record<string, string>>;

export interface HtmlTag {
  name: string;
  closing: boolean;
  attributes: HtmlAttributes;
  /** Where the text after the tag begins. */
  end: number;
}

/** The tag that starts at `at`, or undefined where "<" is only a character. Never looks back. */
export function readTag(html: string, at: number, noMoreEnds: { value: boolean }): HtmlTag | undefined {
  const closing = html[at + 1] === "/";
  const name = /^[a-z][a-z0-9:-]*/iu.exec(html.slice(at + (closing ? 2 : 1), at + 40))?.[0].toLowerCase();
  if (!name || noMoreEnds.value) return undefined;
  const end = tagEnd(html, at + name.length);
  if (end < 0) { noMoreEnds.value = true; return undefined; }
  const inside = closing ? "" : html.slice(at + 1 + name.length, Math.min(end, at + MAX_ATTRIBUTE_CHARS));
  return { name, closing, attributes: attributesOf(inside), end: end + 1 };
}

/** A ">" inside a quoted value does not end the tag. A quote that never closes is not believed. */
function tagEnd(html: string, from: number): number {
  const first = html.indexOf(">", from);
  if (first < 0) return -1;
  for (let end = first, tries = 0; tries < 8 && end > 0 && end - from < MAX_ATTRIBUTE_CHARS; tries += 1) {
    const inside = html.slice(from, end);
    if ((inside.split("\"").length - 1) % 2 === 0) return end;
    end = html.indexOf(">", end + 1);
  }
  return first;
}

function attributesOf(inside: string): HtmlAttributes {
  if (!inside.trim()) return {};
  const found: Record<string, string> = {};
  for (const [, name, double, single, bare] of inside.matchAll(ATTRIBUTE)) {
    const key = name!.toLowerCase();
    if (!(key in found)) found[key] = double ?? single ?? bare ?? "";
  }
  return found;
}

export function isBlock(name: string): boolean { return BLOCKS.has(name); }
export function isUnread(name: string): boolean { return UNREAD.has(name); }
export function isVoid(name: string): boolean { return VOID.has(name); }

/** Menus, cookie questions, dialogs and lists of other jobs: around the content, not part of it. */
export function isChrome({ name, attributes }: HtmlTag): boolean {
  if (CHROME_TAGS.has(name) || "hidden" in attributes) return true;
  if (NEVER_CHROME.has(name)) return false;
  return CHROME_ROLES.test(attributes.role ?? "")
    || CHROME_NAMES.test(`${attributes.id ?? ""} ${attributes.class ?? ""}`);
}

export function isBold({ name, attributes }: HtmlTag): boolean {
  return /^(?:h[2-6]|strong|b|dt|th)$/u.test(name) || /font-weight\s*:\s*(?:bold|[6-9]00)/iu.test(attributes.style ?? "");
}

export function keepsLineBreaks({ name, attributes }: HtmlTag): boolean {
  return name === "pre" || /white-space\s*:\s*(?:pre|break-spaces)/iu.test(attributes.style ?? "");
}
