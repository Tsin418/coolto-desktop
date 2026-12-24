import { canTransitionApplication } from "./application-status.js";
import type { ApplicationStatusEvent, InterviewRound } from "./child-types.js";
import { standingStatusEvents } from "./status-history.js";
import type { ApplicationRecord } from "./types.js";

export const QUIET_DAYS = 30;

/** Applications that can be given up: nothing moved for 30 days and no interview is ahead. */
export function quietApplications(
  applications: readonly ApplicationRecord[],
  events: readonly ApplicationStatusEvent[],
  interviews: readonly InterviewRound[],
  now = Date.now(),
): ApplicationRecord[] {
  const latest = new Map<string, number>();
  const seen = (id: string, value: string | null) => {
    const time = value ? Date.parse(value) : Number.NaN;
    if (Number.isFinite(time)) latest.set(id, Math.max(latest.get(id) ?? 0, time));
  };
  for (const item of applications) seen(item.id, item.appliedAt ?? item.createdAt);
  // A status set by mistake and taken back is no news from the employer.
  for (const { id } of applications) {
    const own = events.filter((event) => event.applicationId === id);
    for (const event of standingStatusEvents(own)) seen(id, event.occurredAt);
  }
  for (const round of interviews) {
    // One without a time yet is still being arranged.
    if (round.status !== "canceled") seen(round.applicationId, round.scheduledAt ?? new Date(now).toISOString());
  }
  return applications.filter((item) => canTransitionApplication(item.status, "no_response")
    && now - (latest.get(item.id) ?? now) >= QUIET_DAYS * 86_400_000);
}
