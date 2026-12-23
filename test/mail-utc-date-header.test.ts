import assert from "node:assert/strict";
import test from "node:test";

import { mailFileText } from "../src/inbox-signals/mail-file-text.js";
import { checkMailTime } from "../src/inbox-signals/mail-time-check.js";
import { resolveInstant } from "../src/tracker/zoned-instant.js";

const HERE = "America/Los_Angeles";

/**
 * Mail systems of many companies and applicant tracking services stamp every mail in UTC. "+0000"
 * then says nothing about where the sender is: this one was written at 16:30 on Monday 21 December
 * in California, to somebody in California.
 */
const eml = new TextEncoder().encode([
  "From: Dana Reyes <dana@northwind.example>", "To: wei@mail.example", "Subject: Quick call",
  "Date: Tue, 22 Dec 2026 00:30:00 +0000", "Content-Type: text/plain; charset=utf-8", "",
  "Hi Wei, Northwind Robotics here. Are you free for a call tomorrow at 10am? Thanks, Dana",
].join("\r\n"));

test("a Date header stamped in UTC does not move “tomorrow” to the day after tomorrow", () => {
  const source = mailFileText(eml, { language: "en", deviceZone: HERE });
  assert.match(source, /^Date: 2026-12-21 16:30 \(America\/Los_Angeles\)/mu, "it arrived on Monday afternoon here");
  const check = (wall: string) => checkMailTime({
    source, quote: "tomorrow at 10am", instant: resolveInstant(wall, HERE), day: wall.slice(0, 10), timezone: HERE,
    deviceZone: HERE, now: Date.parse("2026-12-22T01:00:00Z"), kind: "event",
  }).problem;
  assert.equal(check("2026-12-22T10:00"), null, "Tuesday 22 December, the day after the mail was written");
});
