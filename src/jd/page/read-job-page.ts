/**
 * The job behind a link. The page is only a source: its text is brought into lines and then read by
 * the same rules as a pasted posting. A page without a job says why, and what the user can do.
 */
import { fetchPublicHttpsPage, type PublicHttpsDeps, type PublicHttpsPage } from "../../net/fetch-public-https-text.js";
import { readHtmlPage, withoutHeadingMarks, type HtmlPage } from "../../net/html-page.js";
import { assertPublicHttpsUrl } from "../../net/public-https-policy.js";
import { hasRequirementSections, splitRequirementLines } from "../requirement-lines.js";
import { namesPay } from "../posting-vocabulary.js";
import { splitPostings } from "../several-postings.js";
import { namesCompany } from "../duplicates.js";
import { normalizeJdSourceUrl } from "../source.js";
import { headLayout } from "./head-layouts.js";
import { boardLinkOf } from "./board-link.js";
import { boardAnswer, readBoardPage, spelledLike } from "./board-page.js";
import type { JobPage } from "./job-page-types.js";
import { jobsOnPage } from "./page-jobs.js";
import { believed, pageNames } from "./page-names.js";
import { CLOSED_BUT_READABLE, DESCRIBES_SEVERAL, IS_A_LIST, IS_A_LONG_LIST, JOB_PAGE_PROBLEMS, LEADS_TO_LIST, NoJobOnPageError, saysClosed, whyNoJob, type JobPageProblem } from "./page-problem.js";
import { postingText, withoutFooter } from "./page-text.js";
import { structuredPostings, type StructuredPosting } from "./page-structured.js";

/** A frame with the job in it, as career pages embed their job board. */
const JOB_FRAME = /job|career|posting|position|recruit|embed|vacanc|zhaopin/iu;

export async function readJobPage(link: string, deps?: PublicHttpsDeps): Promise<JobPage> {
  const asked = assertPublicHttpsUrl(link);
  const board = boardLinkOf(asked);
  const fromBoard = () => board ? readBoardPage(board, normalizeJdSourceUrl(asked.toString())!, deps) : Promise.resolve(undefined);
  if (!board?.pageFirst) return await fromBoard() ?? readPage(asked, deps);
  return readPage(asked, deps).catch(async (error: unknown) => {
    const page = deps?.signal?.aborted ? undefined : await fromBoard();
    if (page) return page;
    throw error;
  });
}

async function readPage(asked: URL, deps?: PublicHttpsDeps): Promise<JobPage> {
  const fetched = await fetchPublicHttpsPage(asked.toString(), deps);
  if (fetched.kind === "json") return boardAnswer(fetched.body, fetched.url);
  const page = readHtmlPage(fetched.kind === "text" ? `<pre>${fetched.body.replaceAll("&", "&amp;").replaceAll("<", "&lt;")}</pre>` : fetched.body);
  const job = jobOn(page, fetched.url, fetched.cut);
  const jobs = jobsOnPage(page, fetched.url);
  const list = jobs.length > 0 && (!job?.title || structuredPostings(page.jsonLd).length > 1);
  // Sent on to another site that names no job, as a vendor's help page: that is not the job asked for.
  const strayed = !job?.title && siteOf(asked) !== siteOf(fetched.url);
  if (!list && !strayed && job && (job.required.length || job.preferred.length)) {
    if (fetched.cut && !job.complete) throw new Error(JOB_PAGE_PROBLEMS.size);
    return answerOf(job, page, linkOf(asked, fetched.url));
  }
  // What was read of a long list is still a list of jobs.
  if (fetched.cut && jobs.length) return { ...EMPTY, sourceUrl: "", notice: IS_A_LONG_LIST, jobs };
  if (fetched.cut) throw new Error(JOB_PAGE_PROBLEMS.size);
  const framed = await framedJob(page, fetched.url, deps);
  if (framed) return { ...framed, sourceUrl: linkOf(asked, fetched.url) };
  const closed = saysClosed(page);
  // A page that says for certain which job it is, without its description, is no list of others.
  if (job?.title && headLayout(job.rawText.split("\n"))?.strong) throw noJob("script", page, fetched.url);
  if (jobs.length && !(closed && job)) {
    const moved = asked.pathname.replace(/\/+$/u, "") !== fetched.url.pathname.replace(/\/+$/u, "");
    return { ...EMPTY, sourceUrl: "", notice: moved ? LEADS_TO_LIST : IS_A_LIST, jobs };
  }
  // Prose without any heading is still a posting when the page names its job.
  const prose = job && !closed && !page.hasPassword && job.rawText.length >= 200 && describesItself(page, job);
  if (prose) return answerOf(job, page, linkOf(asked, fetched.url));
  throw noJob(whyNoJob(page, fetched.url), page, fetched.url);
}

function noJob(problem: JobPageProblem, page: HtmlPage, url: URL): NoJobOnPageError {
  return new NoJobOnPageError(problem, { url: url.toString(), title: page.title || url.hostname, text: withoutHeadingMarks(page.text) });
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
  const names = withoutCode(pageNames(page, text, url, posting), text, url);
  const shown = hasRequirementSections(text) ? splitRequirementLines(text) : { required: [], preferred: [] };
  const described = posting?.description ? splitRequirementLines(posting.description) : { required: [], preferred: [] };
  const count = (lines: typeof shown) => lines.required.length + lines.preferred.length;
  // A page that lists other jobs beside this one reads as several; its own data holds only this one.
  const crowded = Boolean(posting?.description) && splitPostings(text).length > 1 && !splitPostings(posting!.description).length;
  const complete = Boolean(posting) && count(described) > 0
    && (crowded || (cut ? count(described) >= count(shown) : count(described) > count(shown)));
  if (!names.title && !count(shown) && !count(described)) return undefined;
  return {
    title: names.title ?? "", company: names.company ?? "", location: names.location ?? "",
    rawText: withEmployer(withoutHeadingMarks(complete ? structuredText(posting!, names, crowded ? headPay(text, names.title) : undefined) : withoutFooter(text)), names),
    ...(complete ? described : shown), complete, ...(posting?.expired ? { notice: CLOSED_BUT_READABLE } : {}),
  };
}

/** Workday writes the number of the unit that hires before its legal name: "300 Acme Japan Co., Ltd.". */
function withoutCode(names: ReturnType<typeof pageNames>, text: string, url: URL): ReturnType<typeof pageNames> {
  const coded = /^\d{2,5}\s+(?=\p{L})/u;
  if (!url.hostname.endsWith(".myworkdayjobs.com") || !coded.test(names.company ?? "")) return names;
  return { ...names, company: spelledLike(url.hostname.split(".")[0]!, text) ?? names.company!.replace(coded, "") };
}

/** The employer often stands only in the head of the page, which is not part of the posting. */
function withEmployer(text: string, { title, company }: ReturnType<typeof pageNames>): string {
  if (!company || namesCompany(text, company)) return text;
  const [first = "", ...rest] = text.split("\n");
  return (title && first.trim() === title ? [first, company, ...rest] : [company, first, ...rest]).join("\n");
}

/** "10-15k" alone, as a job board heads its job. */
const SHORT_PAY = /^\d{1,3}\s*[-–~]\s*\d{1,3}\s*[kK万](?:[·•]\d{2}薪)?$/u;
/** The pay at the head of a crowded page is this job's; its data does not always repeat it. */
function headPay(text: string, title: string | undefined): string | undefined {
  const lines = text.split("\n");
  // Only at the head of the page: further down the same name heads another employer's card.
  const at = lines.indexOf(title ?? "");
  if (at < 0 || at > 15) return undefined;
  return lines.slice(at, at + 4).find((line) => line.length <= 40 && (namesPay(line) || SHORT_PAY.test(line)));
}

function structuredText(posting: StructuredPosting, names: ReturnType<typeof pageNames>, pay?: string): string {
  return [names.title, names.company, names.location, pay ?? posting.pay, "", posting.description]
    .filter((line) => line !== undefined).join("\n").trim();
}

export function answerOf({ complete: _complete, ...job }: FoundJob, page: HtmlPage, sourceUrl: string): JobPage {
  // The requirements of several jobs are not one job; each is taken from the text on its own.
  if (splitPostings(job.rawText).length) {
    // Of several jobs no one city is this one's.
    return { ...job, title: "", location: "", required: [], preferred: [], sourceUrl, notice: DESCRIBES_SEVERAL };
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
  return job && (job.required.length || job.preferred.length) ? answerOf(job, inner, "") : undefined;
}

function siteOf(url: URL): string {
  return url.hostname.split(".").slice(/\.(?:com|net|org|gov|edu)\.[a-z]{2}$/u.test(url.hostname) ? -3 : -2).join(".");
}

/** The address the user gave, unless it was only a short form of another site's address. */
export function linkOf(asked: URL, final: URL): string {
  const same = asked.hostname.replace(/^www\./u, "") === final.hostname.replace(/^www\./u, "");
  const kept = new URL(same && asked.pathname.length > 1 ? asked : final);
  if (!same && asked.hash && !kept.hash) kept.hash = asked.hash;
  return normalizeJdSourceUrl(kept.toString())!;
}
