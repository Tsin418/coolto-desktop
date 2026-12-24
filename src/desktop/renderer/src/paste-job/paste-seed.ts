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
}

/** A text with a heading of a description and nothing else to show for it is this long at least. */
const SHORTEST_DESCRIPTION = 40;
const APPLICATIONS_TABLE = /\t.*(?:投递日期|投递时间|状态|进度|status|applied)|(?:投递日期|投递时间|状态|进度|status|applied)[^\n\t]*\t/iu;
const ONE_LINK = /^(?:https?:\/\/|www\.)[^\s]+$/iu;

export async function seedFromText(
  text: string, pageAddress: (text: string) => Promise<string | null>,
): Promise<JdSeed | undefined> {
  const trimmed = text.trim();
  if (ONE_LINK.test(trimmed)) return trimmed.length > 4096 ? undefined : { rawText: trimmed, read: true };
  if (pastedLinks(trimmed).length) return { rawText: trimmed };
  // A table of one's own applications is kept by the tracker's import, not as new jobs.
  if (APPLICATIONS_TABLE.test(trimmed.split("\n", 1)[0]!)) return undefined;
  const page = readPastedPage(text);
  const several = !page && splitPostings(text).length > 1;
  if (!page && !several && !describesAJob(trimmed)) return undefined;
  // Without the address the job is still taken; asking for it must not stand in the way.
  const sourceUrl = several ? "" : await pageAddress(text).catch(() => null) ?? "";
  if (page) {
    const { rawText, title, company, location } = page;
    return { rawText, fields: { title, company, location, sourceUrl }, ...(rawText === trimmed ? {} : { original: text }) };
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
