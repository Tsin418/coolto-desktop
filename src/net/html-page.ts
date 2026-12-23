/**
 * Text of a web page as a person sees it: one line per block, list items with a bullet, table
 * cells with a tab. One pass over the page, so a hostile page cannot stall the main process.
 */
import { decodeHtmlEntities } from "./html-entities.js";
import { isBlock, isBold, isChrome, isUnread, isVoid, keepsLineBreaks, readTag, type HtmlTag } from "./html-tag-kinds.js";

export interface HtmlLink { text: string; href: string }

export interface HtmlPage {
  title: string;
  /** The content, without menus, footers, cookie questions and lists of other jobs. A heading starts with "## ". */
  text: string;
  /** Menus, footers and the like, which still say whose page it is. */
  chrome: string;
  headings: string[];
  links: HtmlLink[];
  frames: string[];
  /** Short texts whose element is named after what it holds (`class="location"`, `itemprop="title"`). */
  named: Record<"place" | "employer", string[]>;
  meta: Readonly<Record<string, string>>;
  jsonLd: string[];
  logos: string[];
  hasPassword: boolean;
  hasScript: boolean;
}

/** Stands between two inline elements that touch in the source; the page keeps them apart. */
const GAP = "\uE000";
/** Stands where a styled piece of text ends and plain text goes on: "<span>公司名称</span>某某公司". */
const END = "\uE001";
const LABEL = /^((?:- )?\p{Script=Han}{0,4}(?:名称|地点|地址|城市|类别|性质|人数|时间|日期|代表人|公司|单位|薪资|学历|经验))\uE001/u;
const OWN_BULLET = /^(?:[-•·●*]|\d{1,2}\s*(?:[、)）]|[.．](?!\d))|[（(]\d{1,2}[)）])/u;
const NAMING = ["class", "itemprop", "data-automation-id", "data-automation", "data-qa", "data-testid", "data-test"];
const MAX_LINKS = 2_000;
const MAX_NAMED_LENGTH = 120;
const MAX_HEADING_LENGTH = 80;
/** A closing tag further from its opening one than this belongs to nothing. */
const MAX_MISNESTED = 60;
/** More lines than this are no heading or name; joining all of them for every tag takes seconds. */
const MAX_CAPTURED_LINES = 130;
const NAMES = {
  place: /(?:^|[\s_-])(?:locations?|job-?location|work-?place|joblocation|job-detail-location|city)(?:$|[\s_-])/iu,
  employer: /(?:^|[\s_-])(?:com(?:pany)?-?_?name|cname|employer(?:-?name)?|advertiser(?:-?name)?|org-?name|hiringorganization)(?:$|[\s_-])/iu,
} as const;
type Named = keyof typeof NAMES;
interface Open {
  name: string; chrome: boolean; pre: boolean; bold: boolean;
  /** Where its text begins: the line, and the place in that line. */
  from: number; column: number;
  named?: Named; heading?: boolean; href?: string;
}

export function readHtmlPage(html: string, maxChars = 50_000): HtmlPage {
  const reader = new PageReader();
  reader.read(html);
  return reader.page(maxChars);
}

/** The lines of a piece of HTML, such as the description a job board hands out. */
export function htmlToLines(html: string, maxChars = 50_000): string {
  const { text, chrome } = readHtmlPage(html, maxChars);
  return withoutHeadingMarks(text || chrome);
}

export function withoutHeadingMarks(text: string): string { return text.replace(/^## /gmu, ""); }

class PageReader {
  readonly #body: string[] = [];
  readonly #chrome: string[] = [];
  readonly #stack: Open[] = [];
  readonly #meta: Record<string, string> = {};
  readonly #found = {
    headings: [] as string[], links: [] as HtmlLink[], frames: [] as string[], jsonLd: [] as string[], logos: [] as string[],
    named: { place: [] as string[], employer: [] as string[] }, title: "", hasPassword: false, hasScript: false,
  };
  #line = "";
  #bullet = false;
  #opened = false;
  #closed = false;
  /** Whether everything on this line so far is a heading or bold. */
  #bold = true;

  public read(html: string): void {
    const noMoreEnds = { value: false };
    let at = 0;
    while (at < html.length) {
      const open = html.indexOf("<", at);
      if (open < 0) { this.#text(html.slice(at)); break; }
      if (open > at) this.#text(html.slice(at, open));
      if (html.startsWith("<!--", open)) {
        const end = html.indexOf("-->", open + 4);
        at = end < 0 ? html.length : end + 3;
        continue;
      }
      const tag = readTag(html, open, noMoreEnds);
      if (!tag) {
        const declaration = /^<[!?]/u.test(html.slice(open, open + 2)) ? html.indexOf(">", open) : -1;
        if (declaration < 0) this.#text("<");
        at = declaration < 0 ? open + 1 : declaration + 1;
        continue;
      }
      at = this.#tag(tag, html);
    }
    this.#endLine();
  }

  #tag(tag: HtmlTag, html: string): number {
    const { name, attributes } = tag;
    if (tag.closing) { this.#close(name); return tag.end; }
    if (name === "title" || isUnread(name)) return this.#unread(tag, html);
    if (name === "meta") {
      const key = (attributes.property ?? attributes.name)?.toLowerCase();
      if (key && attributes.content && !(key in this.#meta)) this.#meta[key] = decodeHtmlEntities(attributes.content).trim();
    }
    if (name === "iframe" && attributes.src) this.#found.frames.push(decodeHtmlEntities(attributes.src));
    if (name === "input" && attributes.type?.toLowerCase() === "password") this.#found.hasPassword = true;
    if (name === "img" && /logo/iu.test(`${attributes.alt} ${attributes.class} ${attributes.src}`) && attributes.alt) {
      this.#found.logos.push(decodeHtmlEntities(attributes.alt).trim());
    }
    if (isBlock(name)) this.#endLine(); else this.#opened = true;
    if ((name === "td" || name === "th") && this.#line.trim()) this.#line += "\t";
    if (name === "li") this.#bullet = true;
    if (isVoid(name)) return tag.end;
    const label = NAMING.map((key) => attributes[key] ?? "").join(" ");
    const named = NAMES.place.test(label) ? "place" : NAMES.employer.test(label) ? "employer" : undefined;
    const chrome = this.#inChrome() || isChrome(tag);
    this.#stack.push({
      name, chrome, pre: this.#inPre() || keepsLineBreaks(tag), bold: name !== "h1" && (this.#stack.at(-1)?.bold || isBold(tag)),
      from: (chrome ? this.#chrome : this.#body).length, column: this.#line.length, ...(named ? { named } : {}), ...(name === "h1" ? { heading: true } : {}),
      ...(name === "a" && attributes.href ? { href: decodeHtmlEntities(attributes.href).trim() } : {}),
    });
    return tag.end;
  }

  /** Scripts, styles and the like end only at their own closing tag; without one they hide nothing. */
  #unread(tag: HtmlTag, html: string): number {
    const closing = new RegExp(`</${tag.name}\\s*>`, "giu");
    closing.lastIndex = tag.end;
    const end = this.#missing.has(tag.name) ? null : closing.exec(html);
    if (!end) { this.#missing.add(tag.name); return tag.end; }
    const inner = html.slice(tag.end, end.index);
    if (tag.name === "title") this.#found.title ||= decodeHtmlEntities(inner).replace(/\s+/gu, " ").trim();
    if (tag.name === "script") {
      this.#found.hasScript = true;
      if (/ld\+json/iu.test(tag.attributes.type ?? "")) this.#found.jsonLd.push(inner);
    }
    this.#opened = this.#closed = true;
    return end.index + end[0].length;
  }
  readonly #missing = new Set<string>();

  #close(name: string): void {
    if (isBlock(name)) this.#endLine(); else this.#closed = true;
    const last = Math.max(0, this.#stack.length - MAX_MISNESTED);
    for (let at = this.#stack.length - 1; at >= last; at -= 1) {
      const open = this.#stack[at]!;
      if (open.name !== name) continue;
      if (open.named || open.heading || open.href) this.#capture(open);
      this.#stack.length = at;
      return;
    }
  }

  #capture(open: Open): void {
    const target = open.chrome ? this.#chrome : this.#body;
    const rest = target.length === open.from ? this.#line.slice(open.column) : this.#line;
    const lines = target.slice(open.from, open.from + MAX_CAPTURED_LINES);
    const text = (lines.length < MAX_CAPTURED_LINES ? [...lines, tidy(rest)] : lines).join("\n").trim();
    if (!text) return;
    const oneLine = text.replace(/^(?:- |## )/gmu, "").replace(/\s+/gu, " ").trim();
    if (open.heading) this.#found.headings.push(oneLine);
    if (open.named && !open.chrome && oneLine.length <= MAX_NAMED_LENGTH) this.#found.named[open.named].push(oneLine);
    if (open.href && this.#found.links.length < MAX_LINKS) {
      this.#found.links.push({ text: text.replace(/^(?:- |## )/gmu, "").split("\n")[0]!.trim(), href: open.href });
    }
  }

  #text(raw: string): void {
    const text = decodeHtmlEntities(raw).replace(/[\uE000\uE001]/gu, "");
    const bold = this.#stack.at(-1)?.bold ?? false;
    if (this.#inPre()) {
      for (const [index, line] of text.split(/\r\n?|\n/u).entries()) {
        if (index > 0) this.#endLine();
        this.#line += line;
        if (line.trim() && !bold) this.#bold = false;
      }
    } else if (text.trim()) {
      const touches = this.#closed && /\S$/u.test(this.#line) && /^\S/u.test(text);
      const gap = !touches ? "" : this.#opened ? GAP : END;
      this.#line += gap + text.replace(/\s+/gu, " ");
      if (!bold) this.#bold = false;
    } else {
      this.#line += text ? " " : "";
      return;
    }
    this.#opened = this.#closed = false;
  }

  #endLine(): void {
    const line = tidy(this.#line);
    const heading = this.#bold && !this.#bullet && line.length <= MAX_HEADING_LENGTH && !/[.。；;，,]$|^##/u.test(line);
    this.#line = "";
    this.#opened = this.#closed = false;
    this.#bold = true;
    if (!line) return;
    this.#target().push(heading ? `## ${line}` : this.#bullet && !OWN_BULLET.test(line) ? `- ${line}` : line);
    this.#bullet = false;
  }

  #target(): string[] { return this.#inChrome() ? this.#chrome : this.#body; }
  #inChrome(): boolean { return this.#stack.at(-1)?.chrome ?? false; }
  #inPre(): boolean { return this.#stack.at(-1)?.pre ?? false; }

  public page(maxChars: number): HtmlPage {
    let [text, chrome] = [this.#body.join("\n"), this.#chrome.join("\n")];
    // A page that keeps its content where others keep their menu is read as a whole.
    if (text.length < 200 && chrome.length > 600) [text, chrome] = [`${text}\n${chrome}`.trim(), ""];
    return { ...this.#found, meta: this.#meta, text: cut(text, maxChars), chrome: cut(chrome, maxChars) };
  }
}

/** Facts set side by side stay apart; a sentence whose words were styled one by one does not fall apart. */
function tidy(line: string): string {
  if (!line.trim()) return "";
  const facts = line.length <= 100 && !/[。；;！!？?]/u.test(line) && !OWN_BULLET.test(line.trim());
  const clean = line.replace(LABEL, "$1 ").replace(/\uE001/gu, "").replace(/[ \r\n\f\v\u00a0]+/gu, " ").replace(/ ?\t[ \t]*/gu, "\t");
  return clean.replace(/(.)?\uE000(?=(.)?)/gu, (_gap, before = "", after = "") => {
    const inside = /\p{P}/u.test(after) || (!facts && /[\p{Script=Han}\p{P}]/u.test(before + after));
    return before + (inside ? "" : facts ? "  " : " ");
  }).trim();
}

function cut(text: string, maxChars: number): string {
  return text.length <= maxChars ? text : Array.from(text).slice(0, maxChars).join("");
}
