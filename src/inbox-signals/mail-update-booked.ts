/** Which tasks of booking a time a saved interview settles. When in doubt, none: a task left over does no harm. */
import type { InterviewInput, InterviewRound, Reminder } from "../tracker/child-types.js";
import { resolveInstant } from "../tracker/zoned-instant.js";

/** A test to book is not settled by a talk, nor the other way round. */
const TEST_TASK = /笔试|测评|\b(?:test|assessment)\b/iu;
const LINKS = /https:\/\/[^\s<>"'，。；、（）()【】《》]+/giu;

export interface Bookings {
  done: Reminder[];
  /** Some task may be about this interview, and nothing tells which. */
  unsure: boolean;
}

export function settledBookings(input: {
  reminders: readonly Reminder[];
  interview: { current: InterviewRound | null; next: InterviewInput };
  texts: readonly string[];
}): Bookings {
  const { current, next } = input.interview;
  const nothing = { done: [], unsure: false };
  if (next.status !== "scheduled" || !next.scheduledAt) return nothing;
  const at = resolveInstant(next.scheduledAt, next.timezone);
  if (current?.scheduledAt && Date.parse(current.scheduledAt) === at) return nothing;
  const test = next.interviewType === "assessment";
  const open = input.reminders.filter((item) => item.link && (item.status === "scheduled" || item.status === "delivered") &&
    TEST_TASK.test(item.title) === test);
  if (open.length === 0) return nothing;
  const written = new Set(input.texts.flatMap((text) => text.match(LINKS) ?? []).map(trimmed));
  const quoted = open.filter((item) => written.has(trimmed(item.link!)));
  if (quoted.length) return { done: quoted, unsure: false };
  // A round that had its time before the task came is moved by something else than that booking.
  const after = (task: Reminder): boolean => !current?.scheduledAt || task.createdAt > current.updatedAt;
  return open.length === 1 && after(open[0]!) ? { done: open, unsure: false } : { done: [], unsure: true };
}

const trimmed = (link: string): string => link.replace(/[.,!?/]+$/u, "");
