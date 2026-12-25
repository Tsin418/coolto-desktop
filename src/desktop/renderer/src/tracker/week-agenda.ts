import type { ApplicationRecord, InterviewRound, Reminder } from "../../../shared/types.js";
import { deadlines, type Deadline } from "../../../../tracker/deadlines.js";
import { resolveInstant } from "../../../../tracker/zoned-instant.js";
import { calendarInterviews, calendarReminders } from "./application-calendar.js";

export interface AgendaItem {
  id: string;
  /** When it starts, as an exact instant. */
  at: string;
  end: number;
  application: ApplicationRecord;
  interview?: InterviewRound;
  reminder?: Reminder;
  /** An offer to answer or a task to hand in by then. */
  deadline?: Deadline;
}
export interface AgendaDay { dateKey: string; items: AgendaItem[] }

/** Midnight of the user's Monday, `weeks` away from the week of `now`. */
export function weekAnchor(now: number, weeks: number): Date {
  const date = new Date(now);
  return new Date(date.getFullYear(), date.getMonth(),
    date.getDate() - (date.getDay() + 6) % 7 + weeks * 7);
}

/** The interviews and reminders of the seven days from `start`, by day; empty days are left out. */
export function weekAgenda(
  start: Date, applications: ApplicationRecord[], interviews: InterviewRound[], reminders: Reminder[],
  now = Date.now(),
): AgendaDay[] {
  const owners = new Map(applications.map((item) => [item.id, item]));
  const until = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7).getTime();
  const items = [
    ...calendarInterviews(applications, interviews, now).flatMap((interview) => {
      const time = interview.scheduledAt ? resolveInstant(interview.scheduledAt, interview.timezone) : Number.NaN;
      return item(interview, time, (interview.durationMinutes ?? 60) * 60_000, { interview });
    }),
    ...calendarReminders(applications, reminders).filter((reminder) => reminder.status !== "dismissed")
      .flatMap((reminder) => item(reminder, Date.parse(reminder.remindAt), 0, { reminder })),
    ...deadlines(applications, reminders).flatMap((deadline) =>
      item({ id: deadline.key, applicationId: deadline.applicationId }, deadline.at, 0, { deadline })),
  ].sort((left, right) => left.at.localeCompare(right.at) || left.id.localeCompare(right.id));

  const days = new Map<string, AgendaItem[]>();
  for (const entry of items) {
    const key = new Date(entry.at).toLocaleDateString("sv-SE");
    days.set(key, [...days.get(key) ?? [], entry]);
  }
  return [...days].map(([dateKey, entries]) => ({ dateKey, items: entries }));

  function item(
    child: { id: string; applicationId: string }, time: number, length: number,
    kind: Pick<AgendaItem, "interview" | "reminder" | "deadline">,
  ): AgendaItem[] {
    if (!Number.isFinite(time) || time < start.getTime() || time >= until) return [];
    return [{ id: child.id, at: new Date(time).toISOString(), end: time + length,
      application: owners.get(child.applicationId)!, ...kind }];
  }
}
