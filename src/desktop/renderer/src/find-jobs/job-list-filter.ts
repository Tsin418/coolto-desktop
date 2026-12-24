import type { FoundJobView } from "../../../shared/types.js";
import { paysEnough } from "./found-job-pay.js";

export type UpdatedWithin = "any" | "7" | "30";
/** At most this many years asked for; "0" is for those without experience. */
export type YearsAsked = "any" | "0" | "1" | "3" | "5";
export interface JobListFilter {
  updated: UpdatedWithin;
  years: YearsAsked;
  /** "any", or the least monthly pay as "CNY:10000". */
  pay: string;
  /** Id of a source; empty for all. */
  source: string;
  dismissed: boolean;
}

/** Narrows what was found, without asking any site again. `sourceName` is the name behind `filter.source`. */
export function shownJobs(jobs: readonly FoundJobView[], filter: JobListFilter, sourceName = "", now = Date.now()): FoundJobView[] {
  const since = filter.updated === "any" ? 0 : now - Number(filter.updated) * 86_400_000;
  const most = filter.years === "any" ? Number.POSITIVE_INFINITY : Number(filter.years);
  return jobs.filter((job) => (filter.dismissed || !job.dismissed) && (!filter.source || job.sourceId === filter.source || job.alsoOn.includes(sourceName)) &&
    // A job without a date or without stated years stays: hiding it would look as if it was gone.
    (!since || !job.updatedAt || Date.parse(job.updatedAt) >= since) && (job.years === null || job.years <= most) &&
    paysEnough(job, filter.pay));
}
