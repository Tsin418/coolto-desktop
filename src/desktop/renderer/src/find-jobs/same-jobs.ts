/** Sources often list one opening several times; those that read alike are shown as one. */
import type { FoundJobView } from "../../../shared/types.js";

export interface SameJobs {
  job: FoundJobView;
  others: FoundJobView[];
}

const plain = (value: string) => value.normalize("NFKC").replace(/\s+/gu, "").toLowerCase();

/** Company, title, city and pay alike. Without a company nothing says two postings are one job. */
function keyOf(job: FoundJobView): string {
  return job.company.trim() ? [job.company, job.title, job.location, job.pay].map((value) => plain(value ?? "")).join("|") : job.id;
}

export function foldSameJobs(jobs: readonly FoundJobView[]): SameJobs[] {
  const groups = new Map<string, FoundJobView[]>();
  for (const job of jobs) {
    const key = keyOf(job);
    const group = groups.get(key);
    if (group) group.push(job);
    else groups.set(key, [job]);
  }
  // The one already saved or applied for stands for the rest, so that it is not collected twice.
  return [...groups.values()].map((group) => {
    const job = group.find((item) => item.applied) ?? group.find((item) => item.jdId) ?? group[0]!;
    return { job, others: group.filter((item) => item !== job) };
  });
}

/** The jobs and every listed one that reads like one of them: putting one away puts them all away. */
export function withSameJobs(jobs: readonly FoundJobView[], listed: readonly FoundJobView[]): FoundJobView[] {
  const keys = new Set(jobs.map(keyOf));
  return [...jobs, ...listed.filter((job) => keys.has(keyOf(job)) && !jobs.some(({ id }) => id === job.id))];
}
