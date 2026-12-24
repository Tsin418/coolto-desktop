/** Times as they are written into a reply: always with the zone they are meant in. */
import { wallTimeOf } from "../tracker/zoned-instant.js";
import type { ReplyLang, ReplyTime } from "./reply-types.js";

export function timeText(start: number, zone: string, lang: ReplyLang): string {
  const wall = wallTimeOf(new Date(start).toISOString(), zone);
  return `${dayText(wall.slice(0, 10), lang)}${lang === "zh" ? "" : " at "}${wall.slice(11)}`;
}

export function rangeText({ start, end }: ReplyTime, zone: string, lang: ReplyLang): string {
  const from = wallTimeOf(new Date(start).toISOString(), zone);
  const to = wallTimeOf(new Date(end).toISOString(), zone);
  return `${dayText(from.slice(0, 10), lang)}${lang === "zh" ? "" : ", "}${from.slice(11)}–${to.slice(11)}`;
}

/** "12月28日（周一）" or "Mon, Dec 28", of a calendar day `YYYY-MM-DD`. */
export function dayText(day: string, lang: ReplyLang): string {
  const date = new Date(`${day}T00:00:00Z`);
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(lang === "zh" ? "zh-CN" : "en-US", { timeZone: "UTC", ...options }).format(date);
  return lang === "zh"
    ? `${date.getUTCMonth() + 1}月${date.getUTCDate()}日（${format({ weekday: "short" })}）`
    : format({ weekday: "short", month: "short", day: "numeric" });
}

/** "北京时间" or "Beijing time, UTC+8"; another zone by its offset on that day. */
export function zoneText(zone: string, at: number, lang: ReplyLang): string {
  if (zone === "Asia/Shanghai") return lang === "zh" ? "北京时间" : "Beijing time, UTC+8";
  const offset = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "shortOffset" })
    .formatToParts(at).find((part) => part.type === "timeZoneName")?.value ?? zone;
  const utc = offset.replace("GMT", "UTC");
  return lang === "zh" ? `${utc === "UTC" ? "UTC+0" : utc} 时间` : utc;
}

/** One name for several times; a clock change between them leaves no single offset to give. */
export function sharedZoneText(zone: string, times: readonly ReplyTime[], lang: ReplyLang): string {
  const named = new Set(times.map(({ start }) => zoneText(zone, start, lang)));
  return named.size === 1 ? [...named][0]! : `${zone} ${lang === "zh" ? "当地时间" : "local time"}`;
}
