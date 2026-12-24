import type { ApplicationRecord, InterviewRound } from "@desktop/types";
import { localeCode, translate, translateFormat } from "../i18n/locale";
import { clockTime } from "../tracker/schedule-time";
import { INTERVIEW_TYPE_LABELS } from "../tracker/tracker-child-labels";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export function roleOf(application: ApplicationRecord): string {
  return application.jdTitleSnapshot ?? application.roleName;
}

export function jobName(application: ApplicationRecord): string {
  return `${application.companyName} · ${roleOf(application)}`;
}

export function roundLabel(interview: Pick<InterviewRound, "roundNumber" | "interviewType">): string {
  return `${translateFormat("第 {round} 轮", { round: interview.roundNumber })} · ${INTERVIEW_TYPE_LABELS[interview.interviewType]}`;
}

/** Calendar days between two moments on this computer's clock. */
export function daysBetween(from: number, to: number): number {
  const midnight = (value: number) => new Date(value).setHours(0, 0, 0, 0);
  return Math.round((midnight(to) - midnight(from)) / (24 * HOUR));
}

/** "今天", "明天", or the date with its weekday. */
export function dayLabel(at: number, now: number): string {
  const near: Record<string, string> = { "-1": "昨天", "0": "今天", "1": "明天" };
  const name = near[String(daysBetween(now, at))];
  return name ? translate(name)
    : new Date(at).toLocaleDateString(localeCode(), { month: "short", day: "numeric", weekday: "short" });
}

export function clockLabel(at: number): string {
  return clockTime(new Date(at).toISOString());
}

export function timeLabel(at: number, now: number): string {
  return `${dayLabel(at, now)} ${clockLabel(at)}`;
}

/** How soon it starts, once that is within a day. */
export function untilLabel(start: number, end: number, now: number): string {
  if (now >= start) return now < end ? translate("进行中") : "";
  const left = start - now;
  if (left < HOUR) return translateFormat("还有 {count} 分钟", { count: Math.max(1, Math.round(left / MINUTE)) });
  return left < 24 * HOUR ? translateFormat("还有 {count} 小时", { count: Math.round(left / HOUR) }) : "";
}

/** A moment with its date and the zone it is meant in, for a text that is read elsewhere. */
export function fullTime(at: string): string {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const date = new Date(at);
  const day = date.toLocaleDateString(localeCode(), { year: "numeric", month: "numeric", day: "numeric" });
  const weekday = date.toLocaleDateString(localeCode(), { weekday: "short" });
  return `${day} ${weekday} ${clockLabel(date.getTime())} (${zone})`;
}
