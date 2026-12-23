import { calendarInviteText, lastDay, type CalendarInviteTime } from "./calendar-invite.js";
import type { MailAuthorizedClient } from "./mail-authorized-client.js";
import { MailHttpError, record } from "./mail-http.js";
import { resolveInstant } from "../tracker/zoned-instant.js";

const EVENT_MESSAGE = /^#?microsoft\.graph\.eventMessage/iu;

/**
 * Graph turns the invite.ics of a meeting request into an eventMessage. Its times are not part of
 * what a message list can select, so the message is read once on its own.
 */
export async function outlookInviteText(
  client: MailAuthorizedClient, message: Record<string, unknown>,
): Promise<string> {
  if (typeof message["@odata.type"] !== "string" || !EVENT_MESSAGE.test(message["@odata.type"]) ||
      typeof message.id !== "string") return "";
  let event: Record<string, unknown>;
  try {
    event = record(await client.json(
      `https://graph.microsoft.com/v1.0/me/messages/${encodeURIComponent(message.id)}`,
    ), "Graph eventMessage");
  } catch (error) {
    // Deleted or moved since the list: the mail text is still there.
    if (error instanceof MailHttpError && [400, 403, 404].includes(error.status)) return "";
    throw error;
  }
  const allDay = event.isAllDay === true;
  const start = eventTime(event.startDateTime, allDay);
  if (!start) return "";
  const location = event.location && typeof event.location === "object"
    ? (event.location as Record<string, unknown>).displayName : undefined;
  return calendarInviteText([{
    title: line(event.subject), start, end: lastDay(start, eventTime(event.endDateTime, allDay)),
    location: line(location), organizer: "",
    canceled: event.meetingMessageType === "meetingCancelled",
  }], Intl.DateTimeFormat().resolvedOptions().timeZone);
}

/** Graph answers in UTC unless a request asks for another zone, which this one does not. */
function eventTime(value: unknown, allDay: boolean): CalendarInviteTime | null {
  const { dateTime, timeZone } = value && typeof value === "object" ? value as Record<string, unknown> : {};
  if (typeof dateTime !== "string") return null;
  // Whole days begin at midnight of no zone in particular; as an instant they would show a clock time.
  if (allDay) return /^\d{4}-\d{2}-\d{2}T/u.test(dateTime) ? { instant: null, wall: dateTime.slice(0, 10), zone: null } : null;
  if (timeZone !== "UTC") return null;
  const instant = resolveInstant(dateTime, "UTC");
  return Number.isFinite(instant)
    ? { instant: new Date(instant).toISOString(), wall: dateTime.slice(0, 16).replace("T", " "), zone: "UTC" }
    : null;
}

function line(value: unknown): string {
  return typeof value === "string" ? value.replace(/\s+/gu, " ").trim().slice(0, 500) : "";
}
