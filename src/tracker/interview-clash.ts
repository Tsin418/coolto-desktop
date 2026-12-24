import type { InterviewRound } from "./child-types.js";
import { resolveInstant } from "./zoned-instant.js";

/** Less than this between two employers leaves no time to finish, travel or calm down. */
export const TIGHT_GAP_MINUTES = 30;
const DEFAULT_MINUTES = 60;

type Slot = Pick<InterviewRound, "scheduledAt"> &
  Partial<Pick<InterviewRound, "id" | "applicationId" | "timezone" | "durationMinutes">>;

export interface InterviewClash {
  interview: InterviewRound;
  overlaps: boolean;
}

/** Interviews with other employers that overlap this one or leave under 30 minutes between. */
export function interviewClashes(slot: Slot, interviews: readonly InterviewRound[]): InterviewClash[] {
  const wanted = span(slot);
  if (!wanted) return [];
  return interviews.flatMap((interview) => {
    if (interview.status !== "scheduled" || interview.id === slot.id
      || interview.applicationId === slot.applicationId) return [];
    const other = span(interview);
    if (!other) return [];
    const gap = Math.max(other.start - wanted.end, wanted.start - other.end);
    return gap < TIGHT_GAP_MINUTES * 60_000 ? [{ interview, overlaps: gap < 0 }] : [];
  });
}

function span(slot: Slot): { start: number; end: number } | undefined {
  if (!slot.scheduledAt) return undefined;
  const start = resolveInstant(slot.scheduledAt, slot.timezone);
  if (!Number.isFinite(start)) return undefined;
  return { start, end: start + (slot.durationMinutes ?? DEFAULT_MINUTES) * 60_000 };
}
