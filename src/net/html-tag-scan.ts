/**
 * Forward-only replacements for the tag regexes used on fetched pages. Patterns such as
 * `/<[^>]+>/g` rescan the rest of the page from every `<` that is never closed, which is
 * quadratic: 200 KB of `<` blocked the main process for ~9 s. Each scan below finds the
 * same matches as its regex, but stops as soon as no later match can exist, so no text
 * is visited twice.
 */

interface ElementSpan {
  start: number;
  innerStart: number;
  innerEnd: number;
  end: number;
}

interface ElementPatterns {
  open: RegExp;
  close: RegExp;
}

const BLOCK_PATTERNS = new Map<string, ElementPatterns>();
const TITLE_PATTERNS: ElementPatterns = { open: /<title/giu, close: /<\/title>/giu };

/**
 * Next match of `<tag…>…</tag>` (`[^>]*>` then lazy `[\s\S]*?`) at or after `from`.
 * An opening tag with no `>` after it, or no closing tag after its `>`, means no later
 * opening tag can match either: its `>` and every closing tag after it lie further on.
 */
function nextElement(html: string, patterns: ElementPatterns, from: number): ElementSpan | undefined {
  patterns.open.lastIndex = from;
  const opening = patterns.open.exec(html);
  if (!opening) return undefined;
  const gt = html.indexOf(">", opening.index + opening[0].length);
  if (gt < 0) return undefined;
  patterns.close.lastIndex = gt + 1;
  const closing = patterns.close.exec(html);
  if (!closing) return undefined;
  return {
    start: opening.index,
    innerStart: gt + 1,
    innerEnd: closing.index,
    end: closing.index + closing[0].length,
  };
}

function blockPatterns(tag: string): ElementPatterns {
  let patterns = BLOCK_PATTERNS.get(tag);
  if (!patterns) {
    patterns = { open: new RegExp(`<${tag}\\b`, "giu"), close: new RegExp(`<\\/${tag}>`, "giu") };
    BLOCK_PATTERNS.set(tag, patterns);
  }
  return patterns;
}

/** Same result as `html.replace(/<tag\b[^>]*>[\s\S]*?<\/tag>/giu, replacement)`. */
export function replaceElements(html: string, tag: string, replacement: string): string {
  const patterns = blockPatterns(tag);
  const parts: string[] = [];
  let from = 0;
  for (let span = nextElement(html, patterns, 0); span; span = nextElement(html, patterns, from)) {
    parts.push(html.slice(from, span.start), replacement);
    from = span.end;
  }
  parts.push(html.slice(from));
  return parts.join("");
}

/** Same result as `html.replace(/<[^>]+>/gu, replacement)`. */
export function replaceTags(html: string, replacement: string): string {
  const parts: string[] = [];
  let from = 0;
  let search = 0;
  for (;;) {
    const lt = html.indexOf("<", search);
    if (lt < 0) break;
    const gt = html.indexOf(">", lt + 1);
    // No `>` after this `<` means none after any later `<` either.
    if (gt < 0) break;
    // `<>` has nothing between the brackets, so `[^>]+` cannot match here.
    if (gt === lt + 1) {
      search = gt;
      continue;
    }
    parts.push(html.slice(from, lt), replacement);
    from = gt + 1;
    search = from;
  }
  parts.push(html.slice(from));
  return parts.join("");
}

/** Same result as `html.match(/<title[^>]*>([\s\S]*?)<\/title>/iu)?.[1]`. */
export function firstTitleInnerHtml(html: string): string | undefined {
  const span = nextElement(html, TITLE_PATTERNS, 0);
  return span ? html.slice(span.innerStart, span.innerEnd) : undefined;
}
