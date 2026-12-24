/** What a pasted or dropped thing is, and what the form for a new job starts with. */
import { pastedLinks } from "../../../../jd/page/link-list.js";
import { isDescriptionHeading, readPastedPage } from "../../../../jd/page/pasted-page.js";
import { readJdTextHints } from "../../../../jd/requirement-lines.js";
import { splitPostings } from "../../../../jd/several-postings.js";

export interface JdSeed {
  rawText: string;
  /** Read from a whole page. A name that was not found stays empty. */
  fields?: { title: string; company: string; location: string; sourceUrl: string };
  /** The whole text, when only the job was taken out of it. */
  original?: string;
  /** A single link, which is read as soon as the form opens. */
  read?: boolean;
  pictures?: File[];
  /** The line of the page that says the job takes no more applications. */
  closed?: string;
}

/** Far above any job page. Reading more than this would hold the window still. */
const LONGEST_PAGE = 200_000;
/** A text with a heading of a description and nothing else to show for it is this long at least. */
const SHORTEST_DESCRIPTION = 40;
const TABLE_COLUMN = /投递日期|投递时间|状态|进度|status|applied/iu;
const ONE_LINK = /^(?:https?:\/\/|www\.)[^\s]+$/iu;

export async function seedFromText(
  text: string, pageAddress: (text: string) => Promise<string | null>,
): Promise<JdSeed | undefined> {
  const trimmed = text.trim();
  if (trimmed.length > LONGEST_PAGE) return undefined;
  if (ONE_LINK.test(trimmed)) return trimmed.length > 4096 ? undefined : { rawText: trimmed, read: true };
  if (pastedLinks(trimmed).length) return { rawText: trimmed };
  // A table of one's own applications is kept by the tracker's import, not as new jobs.
  const first = trimmed.split("\n", 1)[0]!;
  if (first.includes("\t") && TABLE_COLUMN.test(first)) return undefined;
  const page = readPastedPage(text);
  const several = !page && splitPostings(text).length > 1;
  if (!page && !several && !describesAJob(trimmed)) return undefined;
  // Without the address the job is still taken; asking for it must not stand in the way.
  const sourceUrl = several ? "" : await pageAddress(text).catch(() => null) ?? "";
  if (page) {
    const { rawText, title, company, location } = page;
    return {
      rawText, fields: { title, company, location, sourceUrl },
      ...(rawText === trimmed ? {} : { original: text }), ...(page.closed ? { closed: page.closed } : {}),
    };
  }
  if (!sourceUrl) return { rawText: text };
  const hints = readJdTextHints(text);
  return { rawText: text, fields: {
    title: hints.title ?? "", company: hints.company ?? "", location: hints.location ?? "",
    sourceUrl: hints.sourceUrl ?? sourceUrl,
  } };
}

/** A part headed as duties or requirements, or a named job with its employer or place. */
function describesAJob(text: string): boolean {
  if (text.length >= SHORTEST_DESCRIPTION && text.split("\n").some((line) => isDescriptionHeading(line.trim()))) return true;
  const hints = readJdTextHints(text);
  return Boolean(hints.title && hints.location && /招|聘|薪|k\b|hiring|salary|requirements/iu.test(text));
}

/** A second Ctrl+V lands in the name field the cursor went to; a whole page is no name. */
export function repeatsSeed(seed: JdSeed | undefined, pasted: string): boolean {
  const same = (value: string) => value.replace(/\r\n?/gu, "\n").trim();
  const first = seed ? same(seed.original ?? seed.rawText) : "";
  return first.includes("\n") && same(pasted) === first;
}
