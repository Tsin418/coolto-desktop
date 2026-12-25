import { COMPANY_SITE } from "../../../../job-search/types.js";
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
  return jobs.filter((job) => (filter.dismissed || !job.dismissed) && (!filter.source || job.sourceId === filter.source || job.sourceName === sourceName || job.alsoOn.includes(sourceName)) &&
    // A job without a date or without stated years stays: hiding it would look as if it was gone.
    (!since || !job.updatedAt || Date.parse(job.updatedAt) >= since) && (job.years === null || job.years <= most) &&
    paysEnough(job, filter.pay));
}

/** A followed company is read whole, so what meets only a part of the words is set apart. Public sources stay as they are. */
export function apartFromPartial(jobs: readonly FoundJobView[]): { listed: FoundJobView[]; partial: FoundJobView[] } {
  const part = (job: FoundJobView) => job.sourceName === COMPANY_SITE && !job.alsoOn.length && (job.match === "partly" || job.match === "text");
  return { listed: jobs.filter((job) => !part(job)), partial: jobs.filter(part) };
}

export type Narrowing = "updated" | "years" | "pay" | "source";
const OFF: Pick<JobListFilter, Narrowing> = { updated: "any", years: "any", pay: "any", source: "" };

/**
 * Why nothing is listed although the search found jobs: all were put away, or these conditions.
 * A condition whose removal alone would bring jobs back is named; when none does, all that are set.
 */
export function whyNoneShown(
  jobs: readonly FoundJobView[], filter: JobListFilter, sourceName = "", now = Date.now(),
): { putAway: boolean; conditions: Narrowing[] } {
  const putAway = !filter.dismissed && jobs.every((job) => job.dismissed);
  const set = (Object.keys(OFF) as Narrowing[]).filter((key) => filter[key] !== OFF[key]);
  const alone = set.filter((key) => shownJobs(jobs, { ...filter, [key]: OFF[key] }, sourceName, now).length > 0);
  return { putAway, conditions: putAway ? [] : alone.length ? alone : set };
}

export function clearConditions(filter: JobListFilter, conditions: readonly Narrowing[]): void {
  for (const key of conditions) Object.assign(filter, { [key]: OFF[key] });
}
