import assert from "node:assert/strict";
import test from "node:test";

import { signalInterviewNotes } from "../src/inbox-signals/signal-interview-check.js";
import { checkMailTime } from "../src/inbox-signals/mail-time-check.js";
import type { InterviewInput } from "../src/tracker/child-types.js";
import { resolveInstant } from "../src/tracker/zoned-instant.js";

const HERE = "Asia/Shanghai";
/** The mail was sent on Tuesday 22 December 2026. */
const header = (zone: string): string => `From: HR <hr@firm.example>\nSubject: Interview\nDate: 2026-12-22 10:00 (${zone})\n\n`;
const check = (source: string, quote: string, wall: string, zone = HERE) => checkMailTime({
  source, quote, instant: resolveInstant(wall, zone), day: wall.slice(0, 10), timezone: zone,
  deviceZone: zone, now: Date.parse("2026-12-22T04:00:00Z"), kind: "event",
});

test("the first clock time of a mail does not take the date of the mail's own Date line", () => {
  // As a scheduling service writes it: the clock first, the zone, then the date.
  const booked = "02:00pm - 02:30pm (America/New_York) on Tuesday, December 29, 2026";
  assert.equal(check(booked, booked, "2026-12-29T14:00", "America/New_York").problem, null, "without header lines");
  assert.equal(check(header("America/New_York") + booked, booked, "2026-12-29T14:00", "America/New_York").problem, null,
    "with header lines the mail still says 29 December");

  // The date is the one of the interview the tracker already holds; the mail only moves the clock.
  const moved = "您好，面试时间调整为15:30，地点不变，请准时参加。";
  assert.equal(check(moved, "面试时间调整为15:30", "2026-12-29T15:30").problem, null, "without header lines");
  assert.equal(check(header(HERE) + moved, "面试时间调整为15:30", "2026-12-29T15:30").problem, null,
    "with header lines the host must not ask for the day the mail was sent");
});

test("far below the header lines too: a date the host cannot read is left to the Agent, not replaced by the mail's date", () => {
  const body = "Hello Wei,\n\nThank you for your time so far.\n\n\n\n\n\nWe can do the 28th at 4 pm. Please let me know.";
  assert.equal(check(body, "the 28th at 4 pm", "2026-12-28T16:00").problem, null, "without header lines");
  assert.equal(check(header(HERE) + body, "the 28th at 4 pm", "2026-12-28T16:00").problem, null, "with header lines");
});

test("connected mailbox: a short answer that names only the clock is not moved to the day it was sent", () => {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  // Exactly what signalMailText() writes for a mail received on 22 December.
  const mail = `From: hr@acme.example\nSubject: Re: Interview\nDate: 2026-12-22 12:00 (${zone})\n\n` +
    "Hi Wei, 3pm works for us. Talk then!\n\n" +
    "On Mon, 21 Dec 2026 at 09:00, Wei <me@mail.example> wrote:\n> Could we talk on Thursday 24 December, at 2pm or 3pm?";
  const next: InterviewInput = {
    roundNumber: 1, interviewType: "video", scheduledAt: "2026-12-24T15:00", timezone: zone,
    durationMinutes: null, locationOrLink: null, interviewer: null, status: "scheduled",
  };
  assert.doesNotThrow(() => signalInterviewNotes({
    mail, current: null, next, disputed: new Set(), now: Date.parse("2026-12-22T05:00:00Z"),
  }));
});
