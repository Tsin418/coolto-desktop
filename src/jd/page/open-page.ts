/** The jobs on the page the user has open in the built-in browser, named by the rules of a fetched page. */
import type { PageSnapshot } from "../../browser/types.js";
import type { HtmlPage } from "../../net/html-page.js";
import { withoutFacts } from "../posting-vocabulary.js";
import { readJdTextHints } from "../requirement-lines.js";
import { normalizeJdSourceUrl, usableJdSourceUrl } from "../source.js";
import type { JobPage, JobPageLink } from "./job-page-types.js";
import { jobsOnPage } from "./page-jobs.js";
import { answerOf, jobOn } from "./read-job-page.js";
import { CLOSED_BUT_READABLE, saysClosed } from "./page-problem.js";

/** A link as the page shows it, with the lines of the card around it. */
export interface PageLink { href: string; text: string; card: string; company: string }

export type OpenPagePosting = Pick<JobPage, "title" | "company" | "location" | "sourceUrl" | "notice" | "rawText"> & { requirementLines: number };
export type OpenPageJob = Omit<OpenPagePosting, "rawText">;
/** `job`: what the page describes. `jobs`: the others it links to. A page can have both. */
export interface OpenPageJobs { job?: JobPage; jobs: OpenPageLink[] }
/** `card`: what the list says about the job, for when its own page cannot be read. */
export interface OpenPageLink extends JobPageLink { card: string }

/** Prose without any heading is still a posting when it is as long as one. */
const MIN_PROSE = 200;

/** Undefined when the page describes no job; the Agent still has the text of the page. */
export function jobInOpenPage(snapshot: PageSnapshot): OpenPageJob | undefined {
  const posting = postingInOpenPage(snapshot);
  if (!posting) return undefined;
  const { rawText: _text, ...job } = posting;
  return job;
}

/** The same job with its text, for saving it. */
export function postingInOpenPage(snapshot: PageSnapshot): OpenPagePosting | undefined {
  const opened = pageOf(snapshot, []);
  const job = opened && jobOn(opened.page, opened.url);
  if (!opened || !job || job.required.length + job.preferred.length === 0) return undefined;
  const notice = job.notice ?? (saysClosed(opened.page) ? CLOSED_BUT_READABLE : undefined);
  return {
    title: job.title, company: job.company, location: job.location, rawText: job.rawText,
    sourceUrl: normalizeJdSourceUrl(opened.url.toString())!,
    requirementLines: job.required.length + job.preferred.length, ...(notice ? { notice } : {}),
  };
}

/** Everything the user can keep from the open page. */
export function jobsInOpenPage(snapshot: PageSnapshot, links: readonly PageLink[]): OpenPageJobs {
  const opened = pageOf(snapshot, links);
  if (!opened) return { jobs: [] };
  const { page, url } = opened;
  const cards = new Map(links.map((link) => [usableJdSourceUrl(link.href), link]));
  const here = normalizeJdSourceUrl(url.toString())!;
  const jobs = jobsOnPage(page, url).filter((link) => link.url !== here).map((link) => described(link, cards.get(link.url)));
  const found = jobOn(page, url);
  const lines = found ? found.required.length + found.preferred.length : 0;
  if (!found || !(lines || (found.title && !jobs.length && found.rawText.length >= MIN_PROSE))) return { jobs };
  // Beside a list, the text on the right is one of its jobs; the address in the bar is still that of the list.
  const listed = jobs.filter(({ title }) => title === found.title);
  const job = answerOf(found, page, listed.length === 1 ? listed[0]!.url : here);
  const company = job.company || (listed.length === 1 ? listed[0]!.company : "") || "";
  return { job: { ...job, company }, jobs };
}

function described(link: JobPageLink, shown: PageLink | undefined): OpenPageLink {
  const lines = (shown?.card ?? "").split("\n").filter((line) => line && line !== link.title && line !== shown?.text);
  const hints = readJdTextHints([link.title, ...lines].join("\n"));
  const company = shown?.company || hints.company;
  return {
    ...link, ...(company ? { company: withoutFacts(company) || company } : {}), ...(hints.location ? { location: hints.location } : {}),
    card: lines.join("\n"),
  };
}

export function pageOf(snapshot: PageSnapshot, links: readonly PageLink[]): { page: HtmlPage; url: URL } | undefined {
  let url: URL;
  try { url = new URL(snapshot.url); } catch { return undefined; }
  if (!/^https?:$/u.test(url.protocol)) return undefined;
  return { url, page: {
    title: snapshot.title, text: snapshot.text, chrome: "", headings: snapshot.headings ?? [], links: links.map(({ href, text }) => ({ href, text })), frames: [],
    named: { place: [], employer: [] }, logos: [], jsonLd: snapshot.jobData ?? [], hasPassword: false, hasScript: true,
    meta: { "og:title": snapshot.ogTitle, "og:description": snapshot.ogDescription },
  } };
}
