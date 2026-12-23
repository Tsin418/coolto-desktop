/** The public JSON of Greenhouse and Lever boards, read by the same adapters as the job search. */
import { greenhouseListing, type GreenhouseJob } from "../../job-scout/greenhouse-job-source.js";
import { leverListing, type LeverJob } from "../../job-scout/lever-job-source.js";
import type { JobSourceListing } from "../../agent-task/browser-lead-types.js";

/** One listing for the address of one job, all of them for the address of a board. */
export function boardListings(body: string, url: URL): JobSourceListing[] {
  const value = parsed(body);
  const jobs = Array.isArray(value) ? value : (value as { jobs?: unknown } | null)?.jobs;
  // "/v1/boards/{board}/jobs" of Greenhouse and "/v0/postings/{board}" of Lever.
  const board = decodeURIComponent(url.pathname.split("/").at(3) ?? "");
  return (Array.isArray(jobs) ? jobs : [value]).flatMap((job: unknown) => {
    if (!job || typeof job !== "object") return [];
    try {
      if ("absolute_url" in job) {
        const { company_name: name } = job as { company_name?: unknown };
        return [greenhouseListing(job as GreenhouseJob, typeof name === "string" ? name : board)];
      }
      return "hostedUrl" in job ? [leverListing(job as LeverJob, board)] : [];
    } catch { return []; }
  });
}

function parsed(body: string): unknown {
  try { return JSON.parse(body); } catch { return undefined; }
}
