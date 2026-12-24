import { localeCode, translate } from "../i18n/locale.js";
import { dateFormat } from "../lib/date-format.js";

const DAY_MS = 86_400_000;

/** "今天 14:00", "明天 14:00" or "12月28日周一 14:00", on this computer's clock. */
export function dayTime(value: string, now = Date.now()): string {
  return `${dayName(value, now)} ${clockTime(value)}`;
}

export function clockTime(value: string): string {
  return dateFormat(localeCode(), {
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(new Date(value));
}

export function dayName(value: string, now = Date.now()): string {
  const date = new Date(value);
  const days = Math.round((midnight(date) - midnight(new Date(now))) / DAY_MS);
  if (days === 0) return translate("今天");
  if (days === 1) return translate("明天");
  return dateFormat(localeCode(), {
    ...(date.getFullYear() === new Date(now).getFullYear() ? {} : { year: "numeric" as const }),
    month: "short", day: "numeric", weekday: "short",
  }).format(date);
}

/** Midnight of the local calendar day, as a number that differs by whole days. */
function midnight(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
}
