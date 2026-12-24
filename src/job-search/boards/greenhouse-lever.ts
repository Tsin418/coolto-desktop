import type { JobSourceListing } from "../../agent-task/browser-lead-types.js";
import { greenhouseListing, type GreenhouseJob } from "../../job-scout/greenhouse-job-source.js";
import { leverListing, type LeverJob } from "../../job-scout/lever-job-source.js";
import { foundJob } from "../found-job.js";
import { lines, object, rows, string } from "../job-text.js";
import type { FoundJob } from "../types.js";
import { boardSource, nameFromKey, type JobBoard } from "./types.js";

export const greenhouseBoard: JobBoard = {
  provider: "greenhouse", name: "Greenhouse",
  hosts: () => ["boards-api.greenhouse.io"],
  pageUrl: (key) => `https://job-boards.greenhouse.io/${encodeURIComponent(key)}`,
  read: async (key, _query, read) => {
    const data = object(await read.json(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(key)}/jobs?content=true`));
    const jobs = rows(data.jobs);
    const company = string(jobs[0]?.company_name) || null;
    const listings = jobs.flatMap((job) => listed(() => greenhouseListing(job as GreenhouseJob, company ?? nameFromKey(key))));
    return { company, total: listings.length, partial: false, jobs: fromListings("greenhouse", key, listings) };
  },
};

export const leverBoard: JobBoard = {
  provider: "lever", name: "Lever",
  hosts: () => ["api.lever.co"],
  pageUrl: (key) => `https://jobs.lever.co/${encodeURIComponent(key)}`,
  read: async (key, _query, read) => {
    const jobs = rows(await read.json(`https://api.lever.co/v0/postings/${encodeURIComponent(key)}?mode=json`));
    const pay = new Map(jobs.map((job) => [string(job.id), lines(job.salaryDescriptionPlain).slice(0, 120)]));
    const listings = jobs.flatMap((job) => listed(() => leverListing(job as LeverJob, nameFromKey(key))));
    return { company: null, total: listings.length, partial: false, jobs: fromListings("lever", key, listings, pay) };
  },
};

/** One broken row must not hide the rest of the board. */
function listed(read: () => JobSourceListing): JobSourceListing[] {
  try { return [read()]; } catch { return []; }
}

function fromListings(
  provider: "greenhouse" | "lever", key: string, listings: JobSourceListing[], pay = new Map<string, string>(),
): FoundJob[] {
  return listings.flatMap((listing) => foundJob(boardSource(provider, key), provider === "lever" ? "Lever" : "Greenhouse", {
    externalId: listing.externalId, title: listing.role, company: listing.company, location: listing.location,
    url: listing.targetUrl, text: listing.description, updatedAt: listing.sourceUpdatedAt, pay: pay.get(listing.externalId) ?? null,
    ...(listing.workplaceType === "remote" ? { remote: true } : {}),
  }) ?? []);
}
