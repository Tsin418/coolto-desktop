import type {
  ApplicationNote, ApplicationTrackerDetail, InterviewRound, Reminder,
} from "./child-types.js";
import { answeredOffer, deadlines, type Deadline } from "./deadlines.js";
import { interviewClashes } from "./interview-clash.js";
import { interviewEnd, needsResult } from "./interview-reminders.js";
import { acceptedOffer, beforeAcceptance, offerWrapUp, type OfferWrapUp } from "./offer-wrap-up.js";
import { quietFollowUp, type FollowUpDays, type TodayFollowUp } from "./today-follow-up.js";
import type { ApplicationRecord } from "./types.js";

const DAY = 86_400_000;
const DAYS_AHEAD = 7;
/** One nobody ticked off for this long is history and not a task for today. */
const REMINDER_WINDOW_MS = 14 * DAY;

export interface TodayInterview {
  application: ApplicationRecord;
  interview: InterviewRound;
  start: number;
  end: number;
  /** An interview somewhere else at the same time, or less than 30 minutes away from it. */
  clash?: { application: ApplicationRecord; start: number; overlaps: boolean };
  /** Written for this round before it took place. */
  prepared: boolean;
}

export interface TodayResult {
  application: ApplicationRecord;
  interview: InterviewRound;
  /** The user wrote something down after this round. */
  reviewed: boolean;
}

export interface TodayReminder {
  application: ApplicationRecord;
  reminder: Reminder;
  due: number;
  late: boolean;
}

/** A saved job nobody applied for yet. */
export interface TodayJob {
  id: string;
  title: string;
  company: string | null;
  /** Set without a company, to tell this job from others of the same name. */
  hint?: string;
  createdAt: string;
  /** The last day to apply, `YYYY-MM-DD`, when the posting names one. */
  deadline: string | null;
}

/** An end that comes soon: of applying for a job, of answering an offer, or of a test to hand in. */
export type TodayDeadline = { at: number } &
  ({ job: TodayJob } | { application: ApplicationRecord; deadline: Deadline });

export interface TodayAgenda {
  interviews: TodayInterview[];
  /** The first one after those days. */
  later?: Pick<TodayInterview, "application" | "interview" | "start">;
  results: TodayResult[];
  reminders: TodayReminder[];
  /** Interview times still to be booked on a page of the employer. */
  booking: TodayReminder[];
  followUps: TodayFollowUp[];
  /** Those within a week, the first one first. */
  deadlines: TodayDeadline[];
  jobs: TodayJob[];
  /** Set while something is still running beside an offer the user accepted. */
  wrapUp?: OfferWrapUp;
}

/** What to do today, from the records of this computer alone. */
export function todayAgenda(input: {
  applications: readonly ApplicationRecord[];
  detail: ApplicationTrackerDetail;
  jobs: readonly TodayJob[];
  days: FollowUpDays;
  now: number;
}): TodayAgenda {
  const { detail, jobs, now } = input;
  const byId = new Map(input.applications.map((item) => [item.id, item]));
  const soon = (at: number) => at >= now && at < endOfDay(now, DAYS_AHEAD);
  // A page to book a time on is listed by itself, from the day it came until it is done.
  const booking = openReminders(byId, detail.reminders.filter((item) => item.link));
  const others = detail.reminders.filter((item) => !item.link);
  const due = deadlines(input.applications, others).filter((item) => soon(item.at));
  // A task listed with its deadline is not listed a second time as a reminder.
  const listed = new Set(due.map((item) => item.reminder?.id));
  const accepted = acceptedOffer(input.applications);
  const wrapUp = offerWrapUp(input.applications, detail.interviews, now);
  // One waiting to be called off is listed there; only one of today also stays in the list, to be joined.
  const listedToWrapUp = new Set(wrapUp?.interviews.filter((item) => item.start >= endOfDay(now))
    .map((item) => item.interview.id));
  const ahead = upcoming(byId, detail, now).filter((item) => !listedToWrapUp.has(item.interview.id));
  const week = endOfDay(now, DAYS_AHEAD);
  const later = ahead.find((item) => item.start >= week);
  return {
    ...(wrapUp ? { wrapUp } : {}),
    ...(later ? { later } : {}),
    interviews: ahead.filter((item) => item.start < week),
    results: detail.interviews.flatMap((interview) => {
      const application = byId.get(interview.applicationId);
      if (!application || !needsResult(interview, detail.interviews, application.status, now)) return [];
      return [{ application, interview, reviewed: roundNotes(detail.notes, interview)
        .some((note) => Date.parse(note.createdAt) >= Date.parse(interview.scheduledAt!)) }];
    }).sort((left, right) => interviewEnd(right.interview) - interviewEnd(left.interview)),
    reminders: dueReminders(byId, others.filter((item) => !listed.has(item.id)), now),
    booking,
    // Nobody chases an answer once an offer is accepted; what was sent after that is a new search.
    followUps: input.applications.flatMap((application) => accepted && beforeAcceptance(application, accepted)
      ? [] : quietFollowUp(application, detail, input.days, now) ?? [])
      .sort((left, right) => right.stage - left.stage || left.days - right.days),
    deadlines: [
      ...jobs.map((job) => ({ at: lastMoment(job.deadline), job })).filter((item) => soon(item.at)),
      ...due.map((deadline) => ({ at: deadline.at, deadline, application: byId.get(deadline.applicationId)! })),
    ].sort((left, right) => left.at - right.at),
    // One whose last day is over cannot be applied for any more.
    jobs: jobs.filter((job) => !job.deadline || lastMoment(job.deadline) >= endOfDay(now, DAYS_AHEAD))
      .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt)),
  };
}

function upcoming(
  applications: ReadonlyMap<string, ApplicationRecord>, detail: ApplicationTrackerDetail, now: number,
): TodayInterview[] {
  const open = detail.interviews.flatMap((interview) => {
    const application = applications.get(interview.applicationId);
    const start = interview.scheduledAt ? Date.parse(interview.scheduledAt) : Number.NaN;
    const end = interviewEnd(interview);
    return application && application.status !== "rejected" && interview.status === "scheduled" && end > now
      ? [{ application, interview, start, end }] : [];
  }).sort((left, right) => left.start - right.start);
  return open.map((item) => {
    const [found] = interviewClashes(item.interview, open.map((other) => other.interview));
    const clash = found && open.find((other) => other.interview.id === found.interview.id);
    return {
      ...item, prepared: roundNotes(detail.notes, item.interview).length > 0,
      ...(clash ? { clash: { application: clash.application, start: clash.start, overlaps: found.overlaps } } : {}),
    };
  });
}

function openReminders(
  applications: ReadonlyMap<string, ApplicationRecord>, reminders: readonly Reminder[],
): TodayReminder[] {
  return reminders.flatMap((reminder) => {
    const application = applications.get(reminder.applicationId);
    if (!application || application.status === "rejected" || answeredOffer(reminder, application) ||
      (reminder.status !== "scheduled" && reminder.status !== "delivered")) return [];
    return [{ application, reminder, due: Date.parse(reminder.dueAt ?? reminder.remindAt), late: false }];
  }).sort((left, right) => left.due - right.due);
}

/** Those due by the end of today, and those shown lately that nobody ticked off. */
function dueReminders(
  applications: ReadonlyMap<string, ApplicationRecord>, reminders: readonly Reminder[], now: number,
): TodayReminder[] {
  return reminders.flatMap((reminder) => {
    const application = applications.get(reminder.applicationId);
    const due = Date.parse(reminder.remindAt);
    if (!application || !Number.isFinite(due) || due >= endOfDay(now) || now - due > REMINDER_WINDOW_MS ||
      answeredOffer(reminder, application) ||
      (reminder.status !== "scheduled" && reminder.status !== "delivered")) return [];
    return [{ application, reminder, due, late: due < now }];
  }).sort((left, right) => left.due - right.due);
}

function roundNotes(notes: readonly ApplicationNote[], interview: InterviewRound): ApplicationNote[] {
  return notes.filter((note) => note.noteType === "interview" && note.interviewRoundId === interview.id);
}

/** The end of a day on the user's clock; NaN for no day. */
function lastMoment(day: string | null | undefined): number {
  return day ? Date.parse(`${day}T23:59:59.999`) : Number.NaN;
}

/** Midnight after today, or after a later day, on the user's clock. */
export function endOfDay(now: number, daysAhead = 0): number {
  const day = new Date(now);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() + daysAhead + 1).getTime();
}
