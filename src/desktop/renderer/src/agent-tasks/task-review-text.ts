import type { TaskReviewLine } from "@desktop/types";
import { joinWords, localeCode, translateFormat } from "../i18n/locale";

/** One line of a review in the language of the window, with its list or moment written out. */
export function reviewLine({ text, values = {} }: TaskReviewLine): string {
  return translateFormat(text, Object.fromEntries(Object.entries(values).map(([key, value]) => [
    key,
    Array.isArray(value) ? joinWords(value) : key === "time" ? moment(String(value)) : value,
  ])));
}

function moment(value: string): string {
  return new Date(value).toLocaleString(localeCode(), {
    dateStyle: "medium", timeStyle: "short", hourCycle: "h23",
  });
}
