import type { Reminder } from "./child-types.js";
import type { ApplicationStatus } from "./types.js";

/** What an offer or a test has to be answered or handed in by. Nothing here is stored. */
export interface DeadlineApplication {
  id: string;
  status: ApplicationStatus;
  updatedAt: string;
  offer?: { replyBy: string | null; decision: string; decidedAt?: string } | null | undefined;
}

export interface Deadline {
  /** What the switch for its automatic reminders is kept under. */
  key: string;
  applicationId: string;
  /** The instant it is over; an offer names a day only, so that day's end. */
  at: number;
  kind: "offer" | "task";
  /** The stored reminder that carries a task's deadline. */
  reminder?: Reminder;
}

export const offerKey = (applicationId: string): string => `offer:${applicationId}`;
export const taskKey = (reminderId: string): string => `due:${reminderId}`;

/** Which record a kept switch belongs to: an offer's application, a task's reminder, or an interview. */
export function mutedSubject(key: string): { type: "application" | "reminder" | "interview_round"; entityId: string } {
  const [, kind, id] = /^(offer|due):(.+)$/u.exec(key) ?? [];
  if (!id) return { type: "interview_round", entityId: key };
  return { type: kind === "offer" ? "application" : "reminder", entityId: id };
}

/** A day of this computer's calendar, `YYYY-MM-DD`. */
export function localDay(at: number | string): string {
  return new Date(at).toLocaleDateString("sv-SE");
}

/** The day an offer still waits for its answer; undefined once it was accepted or declined. */
export function offerDeadline(application: DeadlineApplication): string | undefined {
  const { offer, status } = application;
  return status === "offer" && offer?.decision === "pending" ? offer.replyBy ?? undefined : undefined;
}

/** The titles `notice-deadline.ts` gives the reminder to answer an offer. */
const OFFER_REPLY = new Set(["回复录用通知", "Reply to the offer"]);
/** Those `notice-manual.ts` gives the task to book a time. */
const BOOKING = new Set(["选面试时间", "选笔试时间", "Pick an interview time", "Pick a test time"]);

/**
 * A stored deadline reminder that has nothing left to say: the offer is answered, or the user wrote
 * another last day into it than the one the reminder was made for.
 */
export function answeredOffer(reminder: Reminder, application: DeadlineApplication | undefined): boolean {
  const offer = application?.offer;
  if (!offer) return false;
  // Nobody picks an interview time once the offer is answered, and a declined one asks for nothing.
  // What came after the answer, such as a call about references, is still to do.
  const before = Boolean(offer.decidedAt) && Date.parse(reminder.createdAt) <= Date.parse(offer.decidedAt!);
  if (offer.decision !== "pending" && before && BOOKING.has(taskName(reminder))) return true;
  if (!reminder.dueAt) return false;
  if (offer.decision === "declined" && before) return true;
  const reply = OFFER_REPLY.has(taskName(reminder));
  const sameDay = localDay(reminder.dueAt) === offer.replyBy;
  if (offer.decision !== "pending") return reply || sameDay;
  return reply && Boolean(offer.replyBy) && !sameDay;
}

const open = (reminder: Reminder): boolean => reminder.status === "scheduled" || reminder.status === "delivered";

/** Offers to answer and tasks to hand in, the first one first. One day of one offer is named once. */
export function deadlines(
  applications: readonly DeadlineApplication[], reminders: readonly Reminder[],
): Deadline[] {
  const byId = new Map(applications.map((item) => [item.id, item]));
  const offers: Deadline[] = applications.flatMap((application) => {
    const day = offerDeadline(application);
    return day ? [{
      key: offerKey(application.id), applicationId: application.id,
      at: Date.parse(`${day}T23:59:59.999`), kind: "offer" as const,
    }] : [];
  });
  const tasks: Deadline[] = reminders.flatMap((reminder) => {
    const application = byId.get(reminder.applicationId);
    if (!reminder.dueAt || !open(reminder) || !application || application.status === "rejected" ||
      answeredOffer(reminder, application) || offerDeadline(application) === localDay(reminder.dueAt)) return [];
    return [{
      key: taskKey(reminder.id), applicationId: reminder.applicationId,
      at: Date.parse(reminder.dueAt), kind: "task" as const, reminder,
    }];
  });
  return [...offers, ...tasks].sort((left, right) => left.at - right.at);
}

/** "完成笔试 · 2026-12-30" says the date again; what has to be done is the part before it. */
export function taskName(reminder: Pick<Reminder, "title">): string {
  return reminder.title.split(" · ")[0]!;
}
