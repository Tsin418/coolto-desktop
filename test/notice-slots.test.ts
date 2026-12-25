import assert from "node:assert/strict";
import test from "node:test";

import { readNotice } from "../src/inbox-signals/notice-reading.js";
import { checkMailTime } from "../src/inbox-signals/mail-time-check.js";
import { readSlotOffer } from "../src/inbox-signals/notice-slots.js";
import { signalInterviewNotes } from "../src/inbox-signals/signal-interview-check.js";
import { resolveInstant, wallTimeOf } from "../src/tracker/zoned-instant.js";
import { SLOT_CASES, SLOT_NOW } from "./support/notice-slot-corpus.js";

const ZONE = "Asia/Shanghai";
const clock = (instant: number) => wallTimeOf(new Date(instant).toISOString(), ZONE);

for (const item of SLOT_CASES) {
  test(`${item.fixed ? "settled" : "left to the user"}: ${item.text}`, () => {
    const at = readNotice(item.text, { now: SLOT_NOW, deviceZone: ZONE }).update?.interview?.startsAt;
    assert.equal(at, item.fixed);
    if (item.fixed) return;
    const offer = readSlotOffer(item.text, { now: SLOT_NOW, deviceZone: ZONE });
    if (!item.times && !item.window && !item.link) return void assert.equal(offer, null);
    assert.ok(offer, "something to pick or to book");
    if (item.times) assert.deepEqual(offer.times.map((time) => clock(time.instant)), item.times);
    if (item.window) assert.deepEqual(offer.windows.map((span) => [clock(span.instant), clock(span.until!)]), item.window);
    if (item.link) assert.equal(offer.link, item.link);
    if (item.link && !item.times) assert.equal(offer.kind, "link");
    if (item.due) assert.equal(offer.due?.dueAt, item.due);
  });
}

test("one written time that can be two is offered as both", () => {
  const now = Date.parse("2027-03-20T09:00:00Z");
  const offer = readSlotOffer("Your interview with Contoso is on 31 March 2027 at 14:00 CET.", { now, deviceZone: "Europe/London" });
  assert.equal(offer?.kind, "zone");
  assert.deepEqual(offer.times.map((time) => wallTimeOf(new Date(time.instant).toISOString(), "Europe/London")),
    ["2027-03-31T13:00", "2027-03-31T14:00"]);
});

test("the Agent is refused once for a time that is still to be picked, also from a connected mailbox", () => {
  const ask = "Northwind: please pick a slot for your interview on December 29, 9:00 AM - 5:00 PM.";
  const found = checkMailTime({
    source: ask, quote: ask, instant: resolveInstant("2026-12-29T09:00", ZONE), day: "2026-12-29", timezone: ZONE,
    deviceZone: ZONE, now: SLOT_NOW, kind: "event",
  });
  assert.deepEqual([found.problem, found.open], [null, true]);
  // The mail names no zone, so a time in another one than that of this computer would be refused for that.
  const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const next = {
    roundNumber: 1, interviewType: "other" as const, scheduledAt: "2026-12-29T09:00", timezone: here,
    durationMinutes: null, locationOrLink: null, interviewer: null, status: "scheduled" as const,
  };
  const disputed = new Set<string>();
  const notes = () => signalInterviewNotes({ mail: ask, current: null, next, disputed, now: SLOT_NOW });
  assert.throws(notes, /还没定下来/u);
  assert.ok(notes().includes("time_not_set"));
});
