import { resolveInstant } from "./zoned-instant.js";

export type ReminderDueState = "future" | "due" | "missed";

export function reminderDueState(
  remindAt: string,
  now: Date,
  missedWindowMs = 24 * 60 * 60 * 1_000,
): ReminderDueState {
  const scheduled = Date.parse(remindAt);
  if (!Number.isFinite(scheduled)) throw new Error("提醒时间无效");
  const delay = now.getTime() - scheduled;
  if (delay < 0) return "future";
  return delay <= missedWindowMs ? "due" : "missed";
}


const DAY_ONLY = /^\d{4}-\d{2}-\d{2}$/u;
/** When a reminder that names a day but no time is due, on the user's clock. */
export const REMINDER_DAY_TIME = "09:00";

/** A day without a time means the morning of that day; any other value is left alone. */
export function reminderDayTime(value: string): string {
  const day = value.trim();
  return DAY_ONLY.test(day) ? `${day}T${REMINDER_DAY_TIME}` : value;
}

/**
 * The instant a reminder is due. A day alone means 09:00 and a time without an offset is
 * the user's clock (this computer's zone); an explicit instant is kept as given.
 */
export function reminderInstant(value: string): string {
  const time = resolveInstant(reminderDayTime(value));
  if (!Number.isFinite(time)) throw new Error("提醒时间无效");
  return /(?:[Zz]|[+-]\d{2}:?\d{2})$/u.test(value.trim())
    ? value.trim() : new Date(time).toISOString();
}

export function reminderNotificationText(
  reminder: { title: string },
  missed: boolean,
  application: { companyName?: unknown; roleName?: unknown } | undefined,
): { title: string; body: string } {
  const about = [application?.companyName, application?.roleName]
    .filter((part) => typeof part === "string" && part.trim()).join(" · ");
  return {
    title: missed ? "错过的求职提醒" : "求职提醒",
    body: about ? `${reminder.title}\n${about}` : reminder.title,
  };
}
