import type { ApplicationRecord, InterviewRound, Reminder } from "../../../shared/types.js";
import { answeredOffer } from "../../../../tracker/deadlines.js";

const DEFAULT_INTERVIEW_MINUTES = 60;

/** The next interview still ahead or under way; one left "scheduled" after its end is past. */
export function nextInterview(interviews: InterviewRound[], now: number): InterviewRound | undefined {
  return interviews
    .filter((item) => item.status === "scheduled" && item.scheduledAt &&
      Date.parse(item.scheduledAt) +
        (item.durationMinutes ?? DEFAULT_INTERVIEW_MINUTES) * 60_000 > now)
    .sort((left, right) => Date.parse(left.scheduledAt!) - Date.parse(right.scheduledAt!))[0];
}

/** The next reminder still to come; one missed by over 24 h stays "scheduled" for good. */
export function nextReminder(reminders: Reminder[], now: number, application?: ApplicationRecord): Reminder | undefined {
  return reminders
    .filter((item) => item.status === "scheduled" && Date.parse(item.remindAt) >= now && !answeredOffer(item, application))
    .sort((left, right) => Date.parse(left.remindAt) - Date.parse(right.remindAt))[0];
}
