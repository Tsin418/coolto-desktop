import type { InterviewInput, InterviewRound, Reminder, ReminderInput } from "./child-types.js";
import { resolveInstant } from "./zoned-instant.js";

export interface FollowedReminder {
  reminder: Reminder;
  input: ReminderInput;
  change: "moved" | "closed" | "reopened";
}

/**
 * What the reminders the user set for an interview become when it is saved anew. They keep their
 * distance to it, are closed when it is called off and come back when that is taken back.
 * One with a deadline of its own stays where it is.
 */
export function followInterview(
  current: Pick<InterviewRound, "id" | "scheduledAt" | "timezone" | "status">,
  next: Pick<InterviewInput, "scheduledAt" | "timezone" | "status">,
  reminders: readonly Reminder[],
  now: number,
  /** The reminders that calling the interview off closed; unknown for one called off by an older version. */
  closed?: readonly string[],
): FollowedReminder[] {
  const own = reminders.filter((item) => item.interviewRoundId === current.id);
  if (next.status === "canceled") {
    if (current.status === "canceled") return [];
    return own.filter((item) => item.status === "scheduled" || item.status === "delivered")
      .map((item) => ({ reminder: item, input: { ...inputOf(item), status: "canceled" }, change: "closed" }));
  }
  const back = current.status === "canceled" && next.status === "scheduled";
  // A notice writes the new time as a clock in the zone of the interview, not in that of this computer.
  const delta = next.status === "scheduled" && current.scheduledAt && next.scheduledAt
    ? resolveInstant(next.scheduledAt, next.timezone) - resolveInstant(current.scheduledAt, current.timezone) : 0;
  return own.flatMap((item): FollowedReminder[] => {
    // One the user canceled before the interview was called off stays canceled.
    const reopened = back && item.status === "canceled" && (!closed || closed.includes(item.id));
    const status = reopened ? item.deliveredAt ? "delivered" : "scheduled" : item.status;
    const moves = Boolean(delta) && !item.dueAt && (status === "scheduled" || status === "delivered");
    if (!moves && !reopened) return [];
    const at = Date.parse(item.remindAt) + (moves ? delta : 0);
    // One that was already shown speaks again when its new time is still to come.
    const again = moves && status === "delivered" && at > now;
    return [{
      reminder: item, change: moves ? "moved" : "reopened",
      input: {
        ...inputOf(item), remindAt: new Date(at).toISOString(),
        status: again ? "scheduled" : status, deliveredAt: again ? null : item.deliveredAt,
      },
    }];
  });
}

function inputOf({ interviewRoundId, title, remindAt, status, deliveredAt }: Reminder): ReminderInput {
  return { interviewRoundId, title, remindAt, status, deliveredAt };
}
