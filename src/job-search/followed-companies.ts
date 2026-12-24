/** Companies the user follows: what a new reading of their board changes. Nothing is fetched here. */
import type { BoardPage } from "./boards/types.js";
import type { BoardProvider } from "./boards/board-address.js";
import { namesRole, ONLY_IN_TEXT } from "./keywords.js";
import { matchJobs } from "./match.js";
import type { FoundJob } from "./types.js";

export interface CompanyFilter { keyword: string; city: string }

export interface FollowedCompany {
  /** "<provider>/<sourceKey>", the source of its jobs. */
  id: string;
  provider: BoardProvider;
  sourceKey: string;
  company: string;
  followedAt: string;
  checkedAt: string | null;
  /** Why the last check failed. */
  problem: string | null;
  /** All open jobs of the board, when it says how many. */
  open: number | null;
  /** The open jobs that answer the filter, new ones first; at most `MAX_JOBS` of them. */
  jobs: FoundJob[];
  /** How many answer the filter in all. */
  fitting: number;
  newIds: string[];
  /** Every job seen here before; only another one is new. */
  knownIds: string[];
  /** What a board that searches was asked for; null when it handed out everything. */
  askedFor: string | null;
}

export const MAX_FOLLOWED = 30;
const MAX_JOBS = 60;
const MAX_KNOWN = 6_000;
/** The rest of a text is read again when the job is opened. */
const KEPT_TEXT = 3_000;

export function followed(input: Pick<FollowedCompany, "id" | "provider" | "sourceKey" | "company">, now: string): FollowedCompany {
  return {
    ...input, followedAt: now, checkedAt: null, problem: null, open: null, jobs: [], fitting: 0, newIds: [], knownIds: [], askedFor: null,
  };
}

export function withReading(company: FollowedCompany, page: BoardPage, filter: CompanyFilter, now: Date): FollowedCompany {
  const askedFor = page.partial ? JSON.stringify([filter.keyword, filter.city]) : null;
  // The first reading, or a board asked for other words, shows old jobs for the first time.
  const firstLook = company.checkedAt === null || askedFor !== company.askedFor;
  const known = new Set(company.knownIds);
  const byTitle = namesRole(filter.keyword);
  const fitting = matchJobs(page.jobs, filter, now.getTime()).filter(({ score }) => !byTitle || score > ONLY_IN_TEXT).map(({ job }) => job);
  const stillNew = new Set(company.newIds);
  const isNew = ({ id }: FoundJob) => stillNew.has(id) || (!firstLook && !known.has(id));
  // A new job is what the user follows the company for, so a long list never cuts it off.
  const jobs = [...fitting.filter(isNew), ...fitting.filter((job) => !isNew(job))].slice(0, MAX_JOBS);
  return {
    ...company, checkedAt: now.toISOString(), problem: null, open: page.total ?? company.open, askedFor,
    jobs: jobs.map(shortened), fitting: fitting.length, newIds: jobs.filter(isNew).map(({ id }) => id),
    knownIds: [...new Set([...page.jobs.map(({ id }) => id), ...company.knownIds])].slice(0, MAX_KNOWN),
  };
}

function shortened(job: FoundJob): FoundJob {
  return job.text.length > KEPT_TEXT ? { ...job, text: job.text.slice(0, KEPT_TEXT), complete: false } : job;
}
