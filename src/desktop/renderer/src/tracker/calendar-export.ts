import { shallowRef } from "vue";

import type { InterviewRound } from "@desktop/types";
import { interviewEnd } from "../../../../tracker/interview-reminders.js";

/**
 * Which interviews were handed to a calendar as a file, and as what. A calendar app never hears of
 * a later change from here, so the app says when its copy is out of date.
 */
const KEY = "coolto-calendar-files";
type Exported = Pick<InterviewRound, "id" | "scheduledAt" | "durationMinutes" | "locationOrLink" | "status">;

const changes = shallowRef(0);

function read(): Record<string, string> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return value && typeof value === "object" ? value as Record<string, string> : {};
  } catch { return {}; }
}

function write(value: Record<string, string>): void {
  try { localStorage.setItem(KEY, JSON.stringify(value)); } catch { /* the hint is lost, nothing else */ }
  changes.value += 1;
}

/** The instant, not the text: the same time may be written in another zone. */
const content = (item: Exported) => JSON.stringify([
  item.scheduledAt ? Date.parse(item.scheduledAt) : null, item.durationMinutes, item.locationOrLink,
]);

export function rememberCalendarFile(item: Exported): void {
  write({ ...read(), [item.id]: content(item) });
}

export function forgetCalendarFile(interviewId: string): void {
  const { [interviewId]: gone, ...rest } = read();
  if (gone !== undefined) write(rest);
}

/** The interviews a calendar has as a file, as far as the user has not said that it is dealt with. */
export function calendarFiles(): string[] {
  return Object.keys(read());
}

export function hasCalendarFile(interviewId: string): boolean {
  return read()[interviewId] !== undefined;
}

/** "moved": the calendar shows the old time or place. "canceled": it still shows one that is off. */
export function staleCalendarFile(item: Exported): "moved" | "canceled" | undefined {
  void changes.value;
  const known = read()[item.id];
  if (known === undefined) return undefined;
  // Once it is over, what the calendar shows matters to nobody.
  if (interviewEnd(item) <= Date.now()) return undefined;
  if (item.status === "canceled") return "canceled";
  return item.status === "scheduled" && known !== content(item) ? "moved" : undefined;
}
