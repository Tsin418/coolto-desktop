import type { CalendarEventDraft } from "./calendar-types.js";
import { localStamp, zoneDefinition, zoneOffsetMinutes } from "./ics-timezone.js";

const MAX_LINE_BYTES = 75;

/**
 * One interview as an iCalendar (.ics) file that Outlook, Google Calendar, Apple Calendar
 * and others can add. The UID stays the same for an interview; SEQUENCE counts the seconds
 * since it was created, so every later file is newer without keeping a counter.
 */
export function interviewIcs(input: {
  draft: CalendarEventDraft;
  interviewId: string;
  createdAt: string;
  now: Date;
}): string {
  const { draft, now } = input;
  const start = new Date(draft.startAt);
  const end = new Date(draft.endAt);
  const zone = zoneFor(draft.timezone, start, end);
  const time = (name: string, value: Date) => zone
    ? `${name};TZID=${draft.timezone}:${localStamp(
        new Date(value.getTime() + zoneOffsetMinutes(value.getTime(), draft.timezone) * 60_000))}`
    : `${name}:${utcStamp(value)}`;
  const place = draft.location ?? draft.meetingUrl;
  const sequence = Math.max(0, Math.floor((now.getTime() - Date.parse(input.createdAt)) / 1_000));
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Coolto//Desktop//EN",
    "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    ...(zone ?? []),
    "BEGIN:VEVENT",
    `UID:coolto-interview-${input.interviewId}@coolto.local`,
    `SEQUENCE:${sequence}`,
    `DTSTAMP:${utcStamp(now)}`, `LAST-MODIFIED:${utcStamp(now)}`,
    time("DTSTART", start), time("DTEND", end),
    `SUMMARY:${text(draft.title)}`,
    ...(place ? [`LOCATION:${text(place)}`] : []),
    ...(draft.meetingUrl ? [`URL:${draft.meetingUrl}`] : []),
    `DESCRIPTION:${text([draft.meetingUrl, draft.deepLink].filter(Boolean).join("\n"))}`,
    "STATUS:CONFIRMED", "TRANSP:OPAQUE",
    ...draft.alarmOffsetsMinutes.flatMap((offset) => [
      "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${text(draft.title)}`,
      `TRIGGER:-PT${Math.abs(offset)}M`, "END:VALARM",
    ]),
    "END:VEVENT", "END:VCALENDAR",
  ].map(fold).join("\r\n") + "\r\n";
}

/** A wall time that the clock shows twice cannot be told apart, so that event uses UTC. */
function zoneFor(timezone: string, start: Date, end: Date): string[] | null {
  const ambiguous = [start, end].some((value) => {
    const here = zoneOffsetMinutes(value.getTime(), timezone);
    return [-1, 1].some((side) => {
      const other = zoneOffsetMinutes(value.getTime() + side * 3 * 3_600_000, timezone);
      if (other === here) return false;
      const twin = value.getTime() + (here - other) * 60_000;
      return zoneOffsetMinutes(twin, timezone) === other;
    });
  });
  return ambiguous ? null : zoneDefinition(timezone, start);
}

function utcStamp(value: Date): string {
  return `${localStamp(value)}Z`;
}

function text(value: string): string {
  return value.replace(/\\/gu, "\\\\").replace(/;/gu, "\\;").replace(/,/gu, "\\,")
    .replace(/\r\n|\r|\n/gu, "\\n").replace(/[\u0000-\u001f\u007f]/gu, " ");
}

/** Lines hold at most 75 bytes of UTF-8; a longer one continues after a space. */
function fold(line: string): string {
  const parts: string[] = [];
  let current = "";
  let bytes = 0;
  for (const character of line) {
    const size = Buffer.byteLength(character, "utf8");
    // Every line after the first starts with the space that marks it.
    if (bytes + size > (parts.length ? MAX_LINE_BYTES - 1 : MAX_LINE_BYTES)) {
      parts.push(current);
      current = "";
      bytes = 0;
    }
    current += character;
    bytes += size;
  }
  return [...parts, current].join("\r\n ");
}
