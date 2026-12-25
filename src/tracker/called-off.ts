import type { InterviewRound } from "./child-types.js";
import { interviewEnd } from "./interview-reminders.js";
import type { ApplicationStatus } from "./types.js";

/**
 * An interview still ahead with an employer who has said no. It is not shown as coming; the record
 * stays, so it is back as soon as the status is corrected.
 */
export function calledOff(
  interview: Pick<InterviewRound, "status" | "scheduledAt" | "durationMinutes">,
  status: ApplicationStatus | undefined, now: number,
): boolean {
  return status === "rejected" && interview.status === "scheduled" && !(interviewEnd(interview) <= now);
}
