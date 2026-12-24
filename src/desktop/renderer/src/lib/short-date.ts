import { localeCode } from "../i18n/locale.js";
import { dateFormat } from "./date-format.js";

/** Month and day; a date of another year says which one. */
export function shortDate(value: string, now = Date.now()): string {
  const date = new Date(value);
  return dateFormat(localeCode(), {
    ...(date.getFullYear() === new Date(now).getFullYear() ? {} : { year: "numeric" as const }),
    month: "numeric",
    day: "numeric",
  }).format(date);
}
