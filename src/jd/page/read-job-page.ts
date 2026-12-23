/**
 * The job behind a link. The page is only a source: its text is brought into lines and then read by
 * the same rules as a pasted posting. A page without a job says why, and what the user can do.
 */
import type { JobSourceListing } from "../../agent-task/browser-lead-types.js";
import { fetchPublicHttpsPage, type PublicHttpsDeps, type PublicHttpsPage } from "../../net/fetch-public-https-text.js";
import { readHtmlPage, withoutHeadingMarks, type HtmlPage } from "../../net/html-page.js";
import { hasRequirementSections, readJdTextHints, splitRequirementLines } from "../requirement-lines.js";
import { splitPostings } from "../several-postings.js";
import { namesCompany } from "../duplicates.js";
import { normalizeJdSourceUrl } from "../source.js";
import { boardListings } from "./board-json.js";
import type { JobPage } from "./job-page-types.js";
import { jobsOnPage } from "./page-jobs.js";
import { believed, pageNames } from "./page-names.js";
import { CLOSED_BUT_READABLE, DESCRIBES_SEVERAL, IS_A_LIST, JOB_PAGE_PROBLEMS, LEADS_TO_LIST, NoJobOnPageError, saysClosed, whyNoJob } from "./page-problem.js";
import { postingText } from "./page-text.js";
import { structuredPostings, type StructuredPosting } from "./page-structured.js";

/** A frame with the job in it, as career pages embed their job board. */
const JOB_FRAME = /job|career|posting|position|recruit|embed|vacanc|zhaopin/iu;

export async function readJobPage(link: string, deps?: PublicHttpsDeps): Promise<JobPage> {
  const fetched = await fetchPublicHttpsPage(link.trim(), deps);
  if (fetched.kind === "json") return fromBoard(boardListings(fetched.body, fetched.url), fetched.url);
  const asked = new URL(link.trim());
  const page = readHtmlPage(fetched.kind === "text" ? `<pre>${fetched.body.replaceAll("&", "&amp;").replaceAll("<", "&lt;")}</pre>` : fetched.body);
  const job = jobOn(page, fetched.url, fetched.cut);
  const jobs = jobsOnPage(page, fetched.url);
  const list = jobs.length > 0 && (!job?.title || structuredPostings(page.jsonLd).length > 1);
  if (!list && job && (job.required.length || job.preferred.length)) {
    if (fetched.cut && !job.complete) throw new Error(JOB_PAGE_PROBLEMS.size);
    return answer(job, page, linkOf(asked, fetched.url));
  }
  if (fetched.cut) throw new Error(JOB_PAGE_PROBLEMS.size);
  const framed = await framedJob(page, fetched.url, deps);
  if (framed) return { ...framed, sourceUrl: linkOf(asked, fetched.url) };
  const closed = saysClosed(page);
  if (jobs.length && !(closed && job)) {
    const moved = asked.pathname.replace(/\/+$/u, "") !== fetched.url.pathname.replace(/\/+$/u, "");
    return { ...EMPTY, sourceUrl: "", notice: moved ? LEADS_TO_LIST : IS_A_LIST, jobs };
  }
  // Prose without any heading is still a posting when the page names its job.
  const prose = job && !closed && !page.hasPassword && job.rawText.length >= 200 && describesItself(page, job);
  if (prose) return answer(job, page, linkOf(asked, fetched.url));
  throw new NoJobOnPageError(whyNoJob(page, fetched.url), {
    url: fetched.url.toString(), title: page.title || fetched.url.hostname, text: withoutHeadingMarks(page.text),
  });
}

interface FoundJob extends Omit<JobPage, "sourceUrl"> {
  /** Taken from the structured data, which was read to its end. */
  complete: boolean;
}
const EMPTY = { title: "", company: "", location: "", rawText: "", required: [], preferred: [] };

/**
 * What a page shows, or what its structured data describes when that says more. Of a page that was
 * `cut`, structured data that says as much is taken, as only it is sure to be whole.
 */
export function jobOn(page: HtmlPage, url: URL, cut = false): FoundJob | undefined {
  const postings = structuredPostings(page.jsonLd).filter((item) => believed(page, item));
  // Two postings on one page are a list, whatever the page shows of each.
  const posting = postings.length === 1 ? postings[0] : undefined;
  const text = postingText(page);
  const names = pageNames(page, text, url, posting);
  const shown = hasRequirementSections(text) ? splitRequirementLines(text) : { required: [], preferred: [] };
  const described = posting?.description ? splitRequirementLines(posting.description) : { required: [], preferred: [] };
  const count = (lines: typeof shown) => lines.required.length + lines.preferred.length;
  const complete = Boolean(posting) && count(described) > 0
    && (cut ? count(described) >= count(shown) : count(described) > count(shown));
  if (!names.title && !count(shown) && !count(described)) return undefined;
  return {
    title: names.title ?? "", company: names.company ?? "", location: names.location ?? "",
    rawText: withEmployer(withoutHeadingMarks(complete ? structuredText(posting!, names) : text), names),
    ...(complete ? described : shown), complete, ...(posting?.expired ? { notice: CLOSED_BUT_READABLE } : {}),
  };
}

/** The employer often stands only in the head of the page, which is not part of the posting. */
function withEmployer(text: string, { title, company }: ReturnType<typeof pageNames>): string {
  if (!company || namesCompany(text, company)) return text;
  const [first = "", ...rest] = text.split("\n");
  return (title && first.trim() === title ? [first, company, ...rest] : [company, first, ...rest]).join("\n");
}

function structuredText(posting: StructuredPosting, names: ReturnType<typeof pageNames>): string {
  return [names.title, names.company, names.location, posting.pay, "", posting.description]
    .filter((line) => line !== undefined).join("\n").trim();
}

function answer({ complete: _complete, ...job }: FoundJob, page: HtmlPage, sourceUrl: string): JobPage {
  // The requirements of several jobs are not one job; each is taken from the text on its own.
  if (splitPostings(job.rawText).length) {
    return { ...job, title: "", required: [], preferred: [], sourceUrl, notice: DESCRIBES_SEVERAL };
  }
  return { ...job, sourceUrl, ...(saysClosed(page) ? { notice: CLOSED_BUT_READABLE } : {}) };
}

function describesItself(page: HtmlPage, job: FoundJob): boolean {
  return Boolean(job.title) && !["captcha", "login"].includes(whyNoJob(page, new URL("https://page.invalid/")));
}

/** One more request, checked like a redirect: the frame is where such a page keeps its text. */
async function framedJob(page: HtmlPage, base: URL, deps: PublicHttpsDeps | undefined): Promise<JobPage | undefined> {
  const frame = page.frames.find((address) => JOB_FRAME.test(address));
  if (!frame) return undefined;
  let fetched: PublicHttpsPage;
  try { fetched = await fetchPublicHttpsPage(new URL(frame, base).toString(), deps); } catch (error) {
    if (deps?.signal?.aborted) throw error;
    return undefined;
  }
  const inner = readHtmlPage(fetched.body);
  const job = fetched.kind !== "html" || fetched.cut ? undefined : jobOn(inner, fetched.url);
  return job && (job.required.length || job.preferred.length) ? answer(job, inner, "") : undefined;
}

/** The address the user gave, unless it was only a short form of another site's address. */
function linkOf(asked: URL, final: URL): string {
  const same = asked.hostname.replace(/^www\./u, "") === final.hostname.replace(/^www\./u, "");
  const kept = new URL(same && asked.pathname.length > 1 ? asked : final);
  if (!same && asked.hash && !kept.hash) kept.hash = asked.hash;
  return normalizeJdSourceUrl(kept.toString())!;
}

function fromBoard(listings: readonly JobSourceListing[], url: URL): JobPage {
  const [only, ...others] = listings;
  if (!only) throw new Error(JOB_PAGE_PROBLEMS.none);
  if (others.length) {
    return { ...EMPTY, sourceUrl: "", notice: IS_A_LIST,
      jobs: listings.slice(0, 100).map((job) => ({ title: job.role, url: normalizeJdSourceUrl(job.targetUrl)! })) };
  }
  const company = readJdTextHints(`${only.role}\n${only.description}`).company ?? only.company;
  const rawText = [only.role, company, only.location, "", only.description].filter((line, index) => line || index === 3).join("\n");
  return {
    title: only.role, company, location: only.location, rawText,
    sourceUrl: normalizeJdSourceUrl(only.targetUrl || url.toString())!, ...splitRequirementLines(only.description),
  };
}
