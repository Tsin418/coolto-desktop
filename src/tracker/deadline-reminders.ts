import type { Reminder } from "./child-types.js";
import {
  answeredOffer, localDay, offerDeadline, offerKey, taskKey, type DeadlineApplication,
} from "./deadlines.js";

const MINUTE = 60_000;
const MORNING = "09:00";
/** A deadline this early in the day gets its word two hours before, not after it passed. */
const EARLY_LEAD = 120 * MINUTE;
/** A stored reminder this close to an automatic one stands for it. */
const SAME_TIME = 120 * MINUTE;

export type DeadlineNotice = { kind: "offer" | "due"; sourceId: string; when: "ahead" | "day" };

/** Which deadline a derived reminder speaks about; undefined for any other reminder. */
export function deadlineNotice(reminderId: string): DeadlineNotice | undefined {
  const [kind, sourceId, when] = reminderId.split(":");
  return (kind === "offer" || kind === "due") && sourceId && (when === "ahead" || when === "day")
    ? { kind, sourceId, when } : undefined;
}

/**
 * The morning before and the morning of an offer's last day or a task's deadline. Like the
 * interview reminders: nothing is stored, and of those already due only the latest is returned.
 */
export function deadlineReminders(input: {
  applications: readonly DeadlineApplication[];
  reminders: readonly Reminder[];
  muted: ReadonlySet<string>;
  now: number;
}): Reminder[] {
  const byId = new Map(input.applications.map((item) => [item.id, item]));
  const standing = input.reminders.filter((item) =>
    item.dueAt && (item.status === "scheduled" || item.status === "delivered"));
  const offers = input.applications.flatMap((application) => {
    const day = offerDeadline(application);
    // The reminder saved with the notice says it already, at the time the notice names.
    if (!day || input.muted.has(offerKey(application.id)) || standing.some((item) =>
      item.applicationId === application.id && localDay(item.dueAt!) === day)) return [];
    return due(offerKey(application.id), application.id, [
      { when: "ahead", at: morning(dayBefore(day)) }, { when: "day", at: morning(day) },
    ], Date.parse(application.updatedAt), input.now);
  });
  const tasks = standing.flatMap((reminder) => {
    const application = byId.get(reminder.applicationId);
    const end = Date.parse(reminder.dueAt!);
    if (!application || application.status === "rejected" || end <= input.now ||
      silenced(reminder, application, input.muted)) return [];
    const day = localDay(end);
    const own = Date.parse(reminder.remindAt);
    return due(taskKey(reminder.id), reminder.applicationId, [
      { when: "ahead" as const, at: morning(dayBefore(day)) },
      { when: "day" as const, at: Math.min(morning(day), end - EARLY_LEAD) },
    ].filter(({ at }) => Math.abs(at - own) > SAME_TIME), Date.parse(reminder.createdAt), input.now);
  });
  return [...offers, ...tasks];
}

/** Stored reminders the user switched off with their deadline, or whose offer is answered. */
export function silenced(
  reminder: Reminder, application: DeadlineApplication | undefined, muted: ReadonlySet<string>,
): boolean {
  if (answeredOffer(reminder, application)) return true;
  if (!reminder.dueAt) return false;
  if (application?.status === "rejected") return true;
  return muted.has(taskKey(reminder.id)) ||
    (muted.has(offerKey(reminder.applicationId)) && application?.offer?.replyBy === localDay(reminder.dueAt));
}

function due(
  key: string, applicationId: string, times: readonly { when: "ahead" | "day"; at: number }[],
  known: number, now: number,
): Reminder[] {
  // Whoever just saved it knows about it: nothing from before that moment is due.
  const fresh = times.filter(({ at }) => at >= known);
  const latest = fresh.filter(({ at }) => at <= now).at(-1);
  return fresh.filter((time) => time.at > now || time === latest).map(({ when, at }) => {
    const remindAt = new Date(at).toISOString();
    return {
      id: `${key}:${when}`, applicationId, interviewRoundId: null, title: "", remindAt,
      status: "scheduled", deliveredAt: null, entityVersion: 0, createdAt: remindAt,
      updatedAt: remindAt, deletedAt: null, syncStatus: "clean",
    };
  });
}

function morning(day: string): number {
  return Date.parse(`${day}T${MORNING}:00`);
}

function dayBefore(day: string): string {
  const date = new Date(`${day}T12:00:00`);
  date.setDate(date.getDate() - 1);
  return localDay(date.getTime());
}
