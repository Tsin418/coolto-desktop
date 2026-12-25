import { isNamedTimeZone, resolveInstant, wallTimeOf } from "../tracker/zoned-instant.js";
import { reminderDayTime } from "../tracker/reminder-schedule.js";
import { addDays } from "./mail-date-words.js";
import { checkMailTime } from "./mail-time-check.js";
import { requireQuote } from "./mail-update-evidence.js";
import type { InterviewSource } from "./mail-update-interview.js";
import type { MailDeadline, MailDeadlineInput, MailUpdateNote } from "./mail-update-types.js";

const HOUR = 3_600_000;
const DAY_ONLY = /^\d{4}-\d{2}-\d{2}$/u;

/** A reminder for what a mail asks for by a certain time: the morning before, that morning, or some hours ahead. */
export function deadlineFromMail(
  value: MailDeadlineInput, input: Pick<InterviewSource, "texts" | "deviceZone" | "now" | "disputed" | "typed" | "sentOn">,
): { deadline: MailDeadline | null; notes: MailUpdateNote[] } {
  const source = requireQuote(input.texts, value.timeQuote, "deadline.timeQuote ");
  if (value.timezoneQuote) requireQuote(input.texts, value.timezoneQuote, "deadline.timezoneQuote ");
  const timezone = value.timezone?.trim() || input.deviceZone;
  if (!isNamedTimeZone(timezone)) throw new Error("deadline.timezone 必须是 IANA 时区，例如 Asia/Shanghai");
  const dueAt = value.dueAt.trim();
  const wholeDay = DAY_ONLY.test(dueAt);
  const due = resolveInstant(wholeDay ? `${dueAt}T23:59` : dueAt, timezone);
  if (!Number.isFinite(due)) throw new Error("dueAt 无效：请写成 2026-12-28 或 2026-12-28T18:00");
  const check = input.typed ? { problem: null, zoneStated: true } : checkMailTime({
    sentOn: input.sentOn,
    source, quote: value.timeQuote, instant: wholeDay ? null : due, day: dueAt.slice(0, 10), timezone,
    timezoneQuote: value.timezoneQuote, deviceZone: input.deviceZone, now: input.now, kind: "deadline",
  });
  const differs = input.disputed(check.problem, `deadline ${timezone} ${dueAt} ${value.timeQuote}`);
  if (due <= input.now) return { deadline: null, notes: ["deadline_passed"] };
  const remind = remindAt(due, input);
  return {
    deadline: {
      title: value.title.replace(/\s+/gu, " ").trim(), dueAt: new Date(due).toISOString(),
      dueText: wholeDay ? dueAt : clockText(due, timezone),
      remindAt: new Date(remind).toISOString(), remindText: clockText(remind, input.deviceZone),
    },
    notes: [
      ...differs ? ["time_differs" as const] : [],
      ...wholeDay || value.timezoneQuote || check.zoneStated ? [] : ["zone_not_stated" as const],
    ],
  };
}

export function remindAt(due: number, { deviceZone, now }: { deviceZone: string; now: number }): number {
  const day = wallTimeOf(new Date(due).toISOString(), deviceZone).slice(0, 10);
  const morning = (value: string): number => resolveInstant(reminderDayTime(value), deviceZone);
  const choices = [morning(addDays(day, -1)), morning(day), due - 3 * HOUR];
  return choices.find((time) => time > now && time <= due - 3 * HOUR) ?? Math.max(due - HOUR / 2, now + 60_000);
}

export function clockText(instant: number, timezone: string): string {
  return `${wallTimeOf(new Date(instant).toISOString(), timezone).replace("T", " ")} (${timezone})`;
}
