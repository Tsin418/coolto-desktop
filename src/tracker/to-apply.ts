import type { ApplicationJdOption, ApplicationRecord } from "./types.js";

/** Saved jobs the user has not applied for yet, the newest first. Nothing about it is stored. */
export function jobsToApply(
  jobs: readonly ApplicationJdOption[],
  applications: ReadonlyArray<Pick<ApplicationRecord, "jdId">>,
): ApplicationJdOption[] {
  const applied = new Set(applications.map((item) => item.jdId));
  return jobs.filter((job) => !job.archived && !applied.has(job.id))
    .sort((left, right) => (right.savedAt ?? "").localeCompare(left.savedAt ?? ""));
}
