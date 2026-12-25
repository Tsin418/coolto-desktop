import { resolveInstant } from "../tracker/zoned-instant.js";
import { reminderDayTime } from "../tracker/reminder-schedule.js";
import { localDay } from "../tracker/deadlines.js";
import { addDays } from "./mail-date-words.js";
import { clockText, remindAt } from "./mail-update-deadline.js";
import type { MailBooking, MailBookingInput, MailUpdateNote } from "./mail-update-types.js";

/** The task of booking an interview time. Without a last day none is made up; it is reminded tomorrow. */
export function bookingFromMail(
  value: MailBookingInput, input: { deviceZone: string; now: number },
): { booking: MailBooking; notes: MailUpdateNote[] } {
  const { deviceZone, now } = input;
  const dueAt = value.dueAt ?? "";
  const wholeDay = !dueAt.includes("T");
  const due = dueAt ? resolveInstant(wholeDay ? `${dueAt}T23:59` : dueAt, deviceZone) : Number.NaN;
  const open = due > now;
  const remind = open ? remindAt(due, input)
    : resolveInstant(reminderDayTime(addDays(localDay(now), 1)), deviceZone);
  return {
    booking: {
      title: value.title, link: value.link,
      dueAt: open ? new Date(due).toISOString() : null,
      dueText: open ? wholeDay ? dueAt : clockText(due, deviceZone) : null,
      remindAt: new Date(remind).toISOString(), remindText: clockText(remind, deviceZone),
    },
    notes: dueAt && !open ? ["deadline_passed"] : [],
  };
}
