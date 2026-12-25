import { localeCode } from "../i18n/locale";

/** A clock of this computer (`YYYY-MM-DD HH:mm`) with its weekday, and the year when it is not this one. */
export function noticeTime(value: string): string {
  const date = new Date(value.replace(" ", "T"));
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(localeCode(), {
    ...date.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" },
    month: "short", day: "numeric", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  });
}
