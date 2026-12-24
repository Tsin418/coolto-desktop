import { createHash } from "node:crypto";

import type { InterviewRound } from "../tracker/child-types.js";
import type { Reminder } from "../tracker/child-types.js";
import type { ApplicationRecord } from "../tracker/types.js";
import { automaticAlarmMinutes } from "../tracker/interview-reminders.js";
import { calendarTimezone } from "./calendar-timezone.js";
import type { CalendarEventDraft } from "./calendar-types.js";

type CalendarApplication = Pick<
  ApplicationRecord,
  "id" | "companyName" | "roleName"
>;
type CalendarInterview = Pick<
  InterviewRound,
  "id" | "applicationId" | "roundNumber" | "interviewType" | "scheduledAt" |
  "timezone" | "durationMinutes" | "locationOrLink" | "status"
>;
type CalendarReminder = Pick<Reminder, "interviewRoundId" | "remindAt" | "status">;

export type CalendarMappingErrorCode =
  | "application_mismatch"
  | "missing_schedule"
  | "missing_duration"
  | "invalid_timezone"
  | "invalid_deep_link";

export class CalendarMappingError extends Error {
  public constructor(readonly code: CalendarMappingErrorCode, message: string) {
    super(message);
    this.name = "CalendarMappingError";
  }
}

export function interviewCalendarEvent(input: {
  application: CalendarApplication;
  interview: CalendarInterview;
  deepLink: string;
  reminders?: CalendarReminder[];
  /** The language of the title the user will read in the calendar. */
  language?: "zh-CN" | "en-US";
}): CalendarEventDraft {
  const { application, interview } = input;
  if (application.id !== interview.applicationId) {
    throw new CalendarMappingError("application_mismatch", "面试不属于当前投递");
  }
  const start = interview.scheduledAt ? new Date(interview.scheduledAt) : null;
  if (!start || !Number.isFinite(start.getTime())) {
    throw new CalendarMappingError("missing_schedule", "面试时间尚未确认，请先编辑这场面试并填写时间");
  }
  if (!interview.durationMinutes || interview.durationMinutes < 1) {
    throw new CalendarMappingError("missing_duration", "面试时长尚未确认，请先编辑这场面试并填写时长");
  }
  const timezone = calendarTimezone(interview.timezone);
  if (!timezone) {
    throw new CalendarMappingError("invalid_timezone", "面试时区无效");
  }
  const deepLink = safeDeepLink(input.deepLink);
  const end = new Date(start.getTime() + interview.durationMinutes * 60_000);
  const place = eventPlace(interview.locationOrLink);
  return {
    sourceId: `coolto:interview:${interview.id}`,
    title: `${application.companyName} · ${application.roleName} · ` + (input.language === "en-US"
      ? `Round ${interview.roundNumber} ${ENGLISH_TYPES[interview.interviewType]}`
      : `第 ${interview.roundNumber} 轮${typeLabel(interview.interviewType)}`),
    startAt: start.toISOString(),
    endAt: end.toISOString(),
    timezone,
    location: place.location,
    meetingUrl: place.meetingUrl,
    notes: deepLink,
    deepLink,
    alarmOffsetsMinutes: alarmOffsets(input.reminders ?? [], interview.id, start),
  };
}

export function calendarEventFingerprint(draft: CalendarEventDraft): string {
  return createHash("sha256").update(JSON.stringify(draft)).digest("hex");
}

function eventPlace(value: string | null): {
  location: string | null;
  meetingUrl: string | null;
} {
  const place = value?.trim() || null;
  if (!place) return { location: null, meetingUrl: null };
  try {
    const url = new URL(place);
    if (["http:", "https:"].includes(url.protocol) && !url.username && !url.password) {
      return { location: null, meetingUrl: url.toString() };
    }
  } catch {}
  return { location: place, meetingUrl: null };
}

function safeDeepLink(value: string): string {
  try {
    const url = new URL(value);
    if (!["coolto:", "https:"].includes(url.protocol) || url.username || url.password ||
        value.length > 2_048) throw new Error("invalid");
    return url.toString();
  } catch {
    throw new CalendarMappingError("invalid_deep_link", "Calendar 深链无效");
  }
}

/** Minutes relative to the start: the reminders the user set and the automatic ones. */
function alarmOffsets(
  reminders: CalendarReminder[],
  interviewId: string,
  start: Date,
): number[] {
  const own = [...new Set(reminders.flatMap((reminder) => {
    if (reminder.interviewRoundId !== interviewId || reminder.status !== "scheduled") return [];
    const remindAt = Date.parse(reminder.remindAt);
    if (!Number.isFinite(remindAt) || remindAt >= start.getTime()) return [];
    return [Math.round((remindAt - start.getTime()) / 60_000)];
  }))];
  const automatic = automaticAlarmMinutes(own.map((offset) => -offset)).map((minutes) => -minutes);
  return [...own, ...automatic].sort((a, b) => a - b);
}

export function interviewTypeName(
  type: InterviewRound["interviewType"], language: "zh-CN" | "en-US",
): string {
  return language === "en-US" ? ENGLISH_TYPES[type] : typeLabel(type);
}

const ENGLISH_TYPES: Record<CalendarInterview["interviewType"], string> = {
  phone: "phone interview", video: "video interview", onsite: "on-site interview",
  hr: "HR interview", technical: "technical interview", case: "case interview", other: "interview",
  group: "group interview", ai: "AI interview", assessment: "assessment",
};

function typeLabel(type: CalendarInterview["interviewType"]): string {
  return ({
    phone: "电话面试", video: "视频面试", onsite: "现场面试", hr: "HR 面试",
    technical: "技术面试", case: "案例面试", other: "面试",
    group: "群面", ai: "AI 面试", assessment: "笔试/测评",
  })[type];
}
