import type { FoundJobView } from "../../../shared/types.js";

export type UpdatedWithin = "any" | "7" | "30";
export interface JobListFilter {
  updated: UpdatedWithin;
  /** Id of a source; empty for all. */
  source: string;
  dismissed: boolean;
}

/** Narrows what was found, without asking any site again. `sourceName` is the name behind `filter.source`. */
export function shownJobs(jobs: readonly FoundJobView[], filter: JobListFilter, sourceName = "", now = Date.now()): FoundJobView[] {
  const since = filter.updated === "any" ? 0 : now - Number(filter.updated) * 86_400_000;
  return jobs.filter((job) => (filter.dismissed || !job.dismissed) && (!filter.source || job.sourceId === filter.source || job.alsoOn.includes(sourceName)) &&
    // A job without a date stays: hiding it would look as if it was gone.
    (!since || !job.updatedAt || Date.parse(job.updatedAt) >= since));
}
