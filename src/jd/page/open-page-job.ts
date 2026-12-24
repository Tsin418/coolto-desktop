/** The job on the page the user has open in the built-in browser, named by the rules of a fetched page. */
import type { PageSnapshot } from "../../browser/types.js";
import { normalizeJdSourceUrl } from "../source.js";
import type { JobPage } from "./job-page-types.js";
import { jobOn } from "./read-job-page.js";
import { CLOSED_BUT_READABLE, saysClosed } from "./page-problem.js";

export type OpenPagePosting = Pick<JobPage, "title" | "company" | "location" | "sourceUrl" | "notice" | "rawText"> & { requirementLines: number };
export type OpenPageJob = Omit<OpenPagePosting, "rawText">;

/** Undefined when the page describes no job; the Agent still has the text of the page. */
export function jobInOpenPage(snapshot: PageSnapshot): OpenPageJob | undefined {
  const { rawText: _text, ...job } = postingInOpenPage(snapshot) ?? { rawText: "" };
  return "title" in job ? job : undefined;
}

export function postingInOpenPage(snapshot: PageSnapshot): OpenPagePosting | undefined {
  let url: URL;
  try { url = new URL(snapshot.url); } catch { return undefined; }
  if (!/^https?:$/u.test(url.protocol)) return undefined;
  const page = {
    title: snapshot.title, text: snapshot.text, chrome: "", headings: snapshot.headings ?? [], links: [], frames: [],
    named: { place: [], employer: [] }, logos: [], jsonLd: snapshot.jobData ?? [], hasPassword: false, hasScript: true,
    meta: { "og:title": snapshot.ogTitle, "og:description": snapshot.ogDescription },
  };
  const job = jobOn(page, url);
  if (!job || job.required.length + job.preferred.length === 0) return undefined;
  const notice = job.notice ?? (saysClosed(page) ? CLOSED_BUT_READABLE : undefined);
  return {
    title: job.title, company: job.company, location: job.location, rawText: job.rawText, sourceUrl: normalizeJdSourceUrl(url.toString())!,
    requirementLines: job.required.length + job.preferred.length, ...(notice ? { notice } : {}),
  };
}
