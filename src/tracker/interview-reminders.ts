import type { InterviewRound, Reminder } from "./child-types.js";
import type { ApplicationStatus } from "./types.js";

/** Minutes before an interview at which the app speaks up without being asked. */
export const INTERVIEW_ALARM_MINUTES: readonly number[] = [1_440, 60];
/** An interview without a length counts as one hour. */
export const DEFAULT_INTERVIEW_MINUTES = 60;

const MINUTE = 60_000;
const RESULT_AFTER_MS = 60 * MINUTE;
/** What nobody answered for this long is history and not a question any more. */
const RESULT_WINDOW_MS = 45 * 24 * 60 * MINUTE;
/** A reminder the user set this close to an automatic one replaces it. */
const SAME_TIME_MINUTES = 15;
const PREFIX = "interview:";

export type InterviewNotice = { interviewId: string; kind: "ahead" | "result" };

type Interview = Pick<InterviewRound,
  "id" | "applicationId" | "roundNumber" | "scheduledAt" | "durationMinutes" | "status" | "updatedAt">;
const SETTLED: readonly (ApplicationStatus | undefined)[] = ["offer", "rejected", "no_response"];

/** The automatic ones, given how many minutes ahead the user already set some by hand. */
export function automaticAlarmMinutes(own: readonly number[]): number[] {
  return INTERVIEW_ALARM_MINUTES.filter((minutes) =>
    !own.some((value) => Math.abs(value - minutes) <= SAME_TIME_MINUTES));
}

/** When the interview is over; NaN while it has no time. */
export function interviewEnd(interview: Pick<InterviewRound, "scheduledAt" | "durationMinutes">): number {
  if (!interview.scheduledAt) return Number.NaN;
  return Date.parse(interview.scheduledAt) +
    (interview.durationMinutes ?? DEFAULT_INTERVIEW_MINUTES) * MINUTE;
}

/** Over, nobody wrote down how it went, and neither the status nor a later round tells it. */
export function needsResult(
  interview: Interview, all: readonly Interview[], status: ApplicationStatus | undefined, now: number,
  /** How long it stays a question of today's page; the details of an application go on offering it. */
  window: number = RESULT_WINDOW_MS,
): boolean {
  const end = interviewEnd(interview);
  return interview.status === "scheduled" && end <= now && now - end <= window && !SETTLED.includes(status) &&
    !all.some((item) => item.applicationId === interview.applicationId &&
      item.status !== "canceled" && item.roundNumber > interview.roundNumber);
}

/** May its result be written down before its time: not once the application or the round is past that. */
export function answerableEarly(
  interview: Interview, all: readonly Interview[], status: ApplicationStatus | undefined,
): boolean {
  const over = { ...interview, scheduledAt: new Date(0).toISOString(), durationMinutes: 0 };
  return needsResult(over, all, status, Number.MAX_SAFE_INTEGER, Number.POSITIVE_INFINITY);
}

/**
 * Reminders that follow from the interviews themselves. Nothing is stored: a moved interview gets
 * new ones and a canceled one has none. Of those due before one interview only the latest is
 * returned, so an app that was closed for a day says one thing and not two.
 */
export function interviewReminders(input: {
  interviews: readonly Interview[];
  /** What the user set by hand. */
  reminders: readonly Reminder[];
  statusOf(applicationId: string): ApplicationStatus | undefined;
  muted: ReadonlySet<string>;
  now: number;
}): Reminder[] {
  return input.interviews.flatMap((interview) => {
    const start = interview.scheduledAt ? Date.parse(interview.scheduledAt) : Number.NaN;
    const status = input.statusOf(interview.applicationId);
    if (interview.status !== "scheduled" || !Number.isFinite(start) ||
      status === "rejected" || input.muted.has(interview.id)) return [];
    // Whoever just saved the interview knows about it: nothing from before that moment is due.
    const known = Date.parse(interview.updatedAt);
    const end = interviewEnd(interview);
    if (end <= input.now) {
      const at = end + RESULT_AFTER_MS;
      return at >= known && needsResult(interview, input.interviews, status, input.now)
        ? [virtual(interview, "result", at)] : [];
    }
    const own = input.reminders.filter((item) => item.interviewRoundId === interview.id &&
      (item.status === "scheduled" || item.status === "delivered"))
      .map((item) => (start - Date.parse(item.remindAt)) / MINUTE);
    // A later one of the user that is due as well already says it.
    const told = Math.max(...own.map((minutes) => start - minutes * MINUTE).filter((at) => at <= input.now));
    const times = automaticAlarmMinutes(own)
      .map((minutes) => ({ minutes, at: start - minutes * MINUTE }))
      .filter(({ at }) => at >= known && at > told)
      .sort((left, right) => left.at - right.at);
    const latestDue = times.filter(({ at }) => at <= input.now).at(-1);
    return times.filter((time) => time.at > input.now || time === latestDue)
      .map(({ minutes, at }) => virtual(interview, String(minutes), at));
  });
}

/** The automatic ones a reminder of the user stood for when it was shown. */
export function replacedReminders(interview: Interview, remindAt: string): Reminder[] {
  const start = Date.parse(interview.scheduledAt ?? "");
  const minutes = (start - Date.parse(remindAt)) / MINUTE;
  return INTERVIEW_ALARM_MINUTES.filter((value) => Math.abs(value - minutes) <= SAME_TIME_MINUTES)
    .map((value) => virtual(interview, String(value), start - value * MINUTE));
}

/** Which interview a derived reminder speaks about; undefined for one the user made. */
export function interviewNotice(reminderId: string): InterviewNotice | undefined {
  if (!reminderId.startsWith(PREFIX)) return undefined;
  const [interviewId, tail] = reminderId.slice(PREFIX.length).split(":");
  return interviewId && tail
    ? { interviewId, kind: tail === "result" ? "result" : "ahead" } : undefined;
}

function virtual(interview: Interview, tail: string, at: number): Reminder {
  const remindAt = new Date(at).toISOString();
  return {
    id: `${PREFIX}${interview.id}:${tail}`, applicationId: interview.applicationId,
    interviewRoundId: interview.id, title: "", remindAt, status: "scheduled", deliveredAt: null,
    entityVersion: 0, createdAt: remindAt, updatedAt: remindAt, deletedAt: null, syncStatus: "clean",
  };
}
