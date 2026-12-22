import assert from "node:assert/strict";
import test from "node:test";

import {
  CalendarMappingError,
  interviewCalendarEvent,
} from "../src/calendar/interview-calendar-event.js";

// EventKit resolves the zone with [NSTimeZone timeZoneWithName:], which needs a
// tz-database ID. Interviews saved before zones were validated (and imports) can
// still hold an offset, which Intl accepts but EventKit rejects as "内容无效".
function draft(timezone: string) {
  return interviewCalendarEvent({
    application: { id: "app-1", companyName: "Acme", roleName: "Eng" },
    interview: {
      id: "interview-1", applicationId: "app-1", roundNumber: 1, interviewType: "video",
      scheduledAt: "2026-12-20T02:00:00.000Z", timezone, durationMinutes: 60,
      locationOrLink: null, status: "scheduled",
    },
    deepLink: "coolto://tracker/application/app-1?interview=interview-1",
  });
}

/** Minutes ahead of UTC that a tz-database zone has at the interview's time. */
function offsetMinutes(zone: string): number {
  const label = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "longOffset" })
    .formatToParts(new Date("2026-12-20T02:00:00.000Z"))
    .find((part) => part.type === "timeZoneName")!.value;
  const match = /GMT(?:([+-])(\d{2}):(\d{2}))?/u.exec(label)!;
  if (!match[1]) return 0;
  return (match[1] === "-" ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3]));
}

test("offset zones reach the calendar as a tz-database zone with the same offset", () => {
  const cases: Array<[string, number]> = [
    ["+08:00", 480], ["+0800", 480], ["-05:00", -300], ["UTC+8", 480], ["GMT+08:00", 480],
    ["utc-3", -180], ["+00:00", 0], ["-00:00", 0], ["+14:00", 840], ["-12:00", -720],
    ["+05:30", 330], ["+05:45", 345], ["+09:30", 570],
  ];
  for (const [timezone, minutes] of cases) {
    const event = draft(timezone);
    assert.match(event.timezone, /^[A-Z][A-Za-z_]+\/[A-Z]/u, `${timezone} -> ${event.timezone}`);
    assert.equal(offsetMinutes(event.timezone), minutes, `${timezone} -> ${event.timezone}`);
    assert.equal(event.startAt, "2026-12-20T02:00:00.000Z", "the instant never moves");
  }
});

test("named zones pass through, with the capitalisation EventKit knows", () => {
  for (const [given, expected] of [
    ["Asia/Hong_Kong", "Asia/Hong_Kong"], ["Asia/Kolkata", "Asia/Kolkata"], ["UTC", "UTC"],
    ["asia/shanghai", "Asia/Shanghai"], ["AMERICA/NEW_YORK", "America/New_York"],
  ]) assert.equal(draft(given!).timezone, expected);
});

test("an offset no zone has, or a made-up name, is refused with the time zone message", () => {
  for (const timezone of ["+08:17", "+23:00", "UTC+25", "Beijing Time", "Mars/Olympus", ""]) {
    assert.throws(() => draft(timezone), (error) =>
      error instanceof CalendarMappingError && error.code === "invalid_timezone", timezone);
  }
});
