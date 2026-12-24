import assert from "node:assert/strict";
import test from "node:test";

import { interviewCalendarEvent } from "../src/calendar/interview-calendar-event.js";
import { interviewIcs } from "../src/calendar/interview-ics.js";
import { zoneDefinition } from "../src/calendar/ics-timezone.js";

const DEEP_LINK = "coolto://tracker/application/app-1?interview=round-1";

function draft(value: Record<string, unknown> = {}, reminders: never[] = []) {
  return interviewCalendarEvent({
    application: { id: "app-1", companyName: "星河科技", roleName: "后端; 平台, 工程师" },
    interview: {
      id: "round-1", applicationId: "app-1", roundNumber: 2, interviewType: "video",
      scheduledAt: "2026-07-01T13:30:00.000Z", timezone: "America/New_York", durationMinutes: 45,
      locationOrLink: "https://meet.example.com/a?b=1&c=2", status: "scheduled", ...value,
    } as never,
    deepLink: DEEP_LINK, reminders,
  });
}
const CREATED = "2026-06-01T00:00:00.000Z";
const at = (value: string) => new Date(value);
const ics = (value: Record<string, unknown> = {}, now = "2026-06-02T00:00:00.000Z", reminders: never[] = []) =>
  interviewIcs({ draft: draft(value, reminders), interviewId: "round-1", createdAt: CREATED, now: at(now) });
/** Undoes line folding, as every reader does. */
const lines = (text: string) => text.replace(/\r\n /gu, "").split("\r\n");
const value = (text: string, name: string) =>
  lines(text).find((line) => line.startsWith(name))?.slice(name.length);

test("an interview file carries the wall time in its own zone, the title, the link and the length", () => {
  const text = ics();
  assert.equal(value(text, "DTSTART;TZID=America/New_York:"), "20260701T093000");
  assert.equal(value(text, "DTEND;TZID=America/New_York:"), "20260701T101500");
  assert.equal(value(text, "SUMMARY:"), "星河科技 · 后端\\; 平台\\, 工程师 · 第 2 轮视频面试");
  assert.equal(value(text, "LOCATION:"), "https://meet.example.com/a?b=1&c=2");
  assert.equal(value(text, "URL:"), "https://meet.example.com/a?b=1&c=2");
  assert.ok(value(text, "DESCRIPTION:")?.includes(DEEP_LINK));
  assert.ok(text.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n"));
  assert.ok(text.endsWith("END:VCALENDAR\r\n"));
});

test("a place is the location and is no link", () => {
  const text = ics({ locationOrLink: "Main St 1, 3rd floor" });
  assert.equal(value(text, "LOCATION:"), "Main St 1\\, 3rd floor");
  assert.equal(value(text, "URL:"), undefined);
});

test("no line is longer than 75 bytes and folding never splits a character", () => {
  const text = ics({ locationOrLink: "上海市浦东新区世纪大道一百号环球金融中心".repeat(6) });
  for (const line of text.split("\r\n")) assert.ok(Buffer.byteLength(line, "utf8") <= 75, line);
  assert.ok(!text.includes("�"));
  assert.equal(value(text, "LOCATION:"), "上海市浦东新区世纪大道一百号环球金融中心".repeat(6));
  assert.ok(!/[^\r]\n/u.test(text), "every line ends with CRLF");
});

test("a changed interview keeps its UID and gets a higher SEQUENCE", () => {
  const first = ics();
  const moved = ics({ scheduledAt: "2026-07-02T13:30:00.000Z" }, "2026-06-02T00:00:05.000Z");
  assert.equal(value(first, "UID:"), "coolto-interview-round-1@coolto.local");
  assert.equal(value(moved, "UID:"), value(first, "UID:"));
  assert.ok(Number(value(moved, "SEQUENCE:")) > Number(value(first, "SEQUENCE:")));
  assert.match(value(first, "SEQUENCE:")!, /^\d+$/u);
  assert.ok(Number(value(first, "SEQUENCE:")) < 2 ** 31);
});

test("a zone with daylight saving time is described by its yearly rules", () => {
  const text = ics();
  const zone = text.slice(text.indexOf("BEGIN:VTIMEZONE"), text.indexOf("END:VTIMEZONE"));
  assert.match(zone, /TZID:America\/New_York\r\n/u);
  const daylight = zone.slice(zone.indexOf("BEGIN:DAYLIGHT"), zone.indexOf("END:DAYLIGHT"));
  assert.match(daylight, /DTSTART:\d{4}03\d{2}T020000\r\n/u);
  assert.match(daylight, /TZOFFSETFROM:-0500\r\nTZOFFSETTO:-0400\r\n/u);
  assert.match(daylight, /RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU\r\n/u);
  const standard = zone.slice(zone.indexOf("BEGIN:STANDARD"), zone.indexOf("END:STANDARD"));
  assert.match(standard, /DTSTART:\d{4}11\d{2}T020000\r\n/u);
  assert.match(standard, /RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU\r\n/u);
});

test("last-Sunday rules, half-hour zones and zones without daylight saving time", () => {
  const berlin = zoneDefinition("Europe/Berlin", at("2026-03-29T10:00:00Z"))!.join("\n");
  assert.match(berlin, /BYMONTH=3;BYDAY=-1SU/u);
  assert.match(berlin, /BYMONTH=10;BYDAY=-1SU/u);
  const shanghai = zoneDefinition("Asia/Shanghai", at("2026-07-01T00:00:00Z"))!.join("\n");
  assert.match(shanghai, /TZOFFSETFROM:\+0800\nTZOFFSETTO:\+0800/u);
  assert.doesNotMatch(shanghai, /DAYLIGHT|RRULE/u);
  assert.match(zoneDefinition("Asia/Kolkata", at("2026-07-01T00:00:00Z"))!.join("\n"), /TZOFFSETTO:\+0530/u);
  const adelaide = zoneDefinition("Australia/Adelaide", at("2026-01-10T00:00:00Z"))!.join("\n");
  assert.match(adelaide, /BYMONTH=10;BYDAY=1SU/u);
  assert.match(adelaide, /BYMONTH=4;BYDAY=1SU/u);
});

// Morocco changes its clock around Ramadan: no yearly rule can say that, UTC is always right.
test("a zone without a yearly rule is written in UTC", () => {
  assert.equal(zoneDefinition("Africa/Casablanca", at("2026-03-01T00:00:00Z")), null);
  const text = ics({ timezone: "Africa/Casablanca" });
  assert.equal(value(text, "DTSTART:"), "20260701T133000Z");
  assert.ok(!text.includes("VTIMEZONE"));
});

test("an interview across a clock change keeps its real start and end", () => {
  const text = ics({
    scheduledAt: "2026-11-01T05:30:00.000Z", durationMinutes: 60, timezone: "America/New_York",
  });
  // 01:30 daylight time to 01:30 standard time: the same wall clock twice, so UTC says it best.
  assert.equal(value(text, "DTSTART:"), "20261101T053000Z");
  assert.equal(value(text, "DTEND:"), "20261101T063000Z");
});

test("reminders of the interview become alarms next to the usual ones", () => {
  const text = ics({}, "2026-06-02T00:00:00.000Z", [
    { interviewRoundId: "round-1", remindAt: "2026-07-01T13:00:00.000Z", status: "scheduled" },
    { interviewRoundId: "other", remindAt: "2026-07-01T12:00:00.000Z", status: "scheduled" },
  ] as never);
  assert.deepEqual(alarms(text), ["-PT1440M", "-PT60M", "-PT30M"]);
});

test("a file has the alarms a day and an hour ahead without any reminder, once each", () => {
  assert.deepEqual(alarms(ics()), ["-PT1440M", "-PT60M"]);
  const own = ics({}, "2026-06-02T00:00:00.000Z", [
    { interviewRoundId: "round-1", remindAt: "2026-07-01T12:35:00.000Z", status: "scheduled" },
  ] as never);
  assert.deepEqual(alarms(own), ["-PT1440M", "-PT55M"], "the user's own reminder replaces the one next to it");
});

function alarms(text: string): string[] {
  return lines(text).filter((line) => line.startsWith("TRIGGER:")).map((line) => line.slice("TRIGGER:".length));
}
