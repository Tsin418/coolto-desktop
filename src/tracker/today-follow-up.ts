import type { ApplicationTrackerDetail } from "./child-types.js";
import { interviewEnd, needsResult } from "./interview-reminders.js";
import { standingStatusEvents } from "./status-history.js";
import type { ApplicationRecord } from "./types.js";

const DAY = 86_400_000;
/** Silence this long is an answer: the page offers to mark such applications together. */
export const STALE_DAYS = 30;

/** How many quiet days are worth asking about, by how far the application got. */
export interface FollowUpDays { applied: number; screening: number; interviewed: number }
export const DEFAULT_FOLLOW_UP_DAYS: Readonly<FollowUpDays> = { applied: 10, screening: 7, interviewed: 5 };

export interface TodayFollowUp {
  application: ApplicationRecord;
  /** 0 applied, 1 in contact, 2 after an interview: the later, the more an answer is worth. */
  stage: 0 | 1 | 2;
  /** Whole days since anything happened. */
  days: number;
  stale: boolean;
}

/** An application nobody heard from for too long; undefined while something is still to come. */
export function quietFollowUp(
  application: ApplicationRecord, detail: ApplicationTrackerDetail, limits: FollowUpDays, now: number,
): TodayFollowUp | undefined {
  if (!["applied", "screening", "interviewing"].includes(application.status)) return undefined;
  const mine = <T extends { applicationId: string }>(items: readonly T[]) =>
    items.filter((item) => item.applicationId === application.id);
  const interviews = mine(detail.interviews).filter((item) => item.status !== "canceled");
  const planned = interviews.some((item) => item.status === "scheduled" &&
    (!item.scheduledAt || interviewEnd(item) > now || needsResult(item, interviews, application.status, now)));
  // Either the user already set a time to come back to it, or the page asks something else first.
  if (planned || mine(detail.reminders).some((item) =>
    item.status === "scheduled" && Date.parse(item.remindAt) > now)) return undefined;
  const ends = interviews.map(interviewEnd);
  const last = Math.max(...[
    Date.parse(application.appliedAt ?? application.createdAt), ...ends,
    // Giving up on it, and taking that back, is not news from the employer.
    ...standingStatusEvents(mine(detail.statusEvents))
      .filter((event) => !event.correction && event.toStatus !== "no_response")
      .map((event) => Date.parse(event.occurredAt)),
    // The user told how it went, "still waiting" included: ask again after the same time.
    ...interviews.filter((item) => item.status === "completed").map((item) => Date.parse(item.updatedAt)),
    ...mine(detail.notes).filter((note) => note.noteType === "follow_up").map((note) => Date.parse(note.createdAt)),
  ].filter(Number.isFinite));
  const stage = application.status === "interviewing" || ends.length ? 2 : application.status === "screening" ? 1 : 0;
  const days = Math.floor((now - last) / DAY);
  const limit = stage === 2 ? limits.interviewed : stage === 1 ? limits.screening : limits.applied;
  return days >= limit ? { application, stage, days, stale: days >= STALE_DAYS } : undefined;
}
