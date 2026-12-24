import assert from "node:assert/strict";
import test from "node:test";

import type { InterviewRound } from "../src/tracker/child-types.js";
import { interviewClashes } from "../src/tracker/interview-clash.js";
import { meetingAccess } from "../src/tracker/meeting-link.js";
import { emptyOffer, parseOffer, yearlySalary } from "../src/tracker/offer.js";

test("a pasted meeting invitation gives a link to open and a number to copy", () => {
  assert.deepEqual(meetingAccess("腾讯会议 https://meeting.tencent.com/dm/AbC123，会议号：123-456-789，密码 0000"),
    { url: "https://meeting.tencent.com/dm/AbC123", code: "123456789" });
  assert.deepEqual(meetingAccess("Zoom Meeting ID: 812 3456 7890"), { code: "81234567890" });
  assert.deepEqual(meetingAccess("https://zoom.us/j/81234567890?pwd=x"), { url: "https://zoom.us/j/81234567890?pwd=x" });
  assert.deepEqual(meetingAccess("杭州市西湖区文三路 100 号，电话 13800001111"), {}, "a phone number is no meeting number");
});

test("only a plain https link can be opened", () => {
  assert.deepEqual(meetingAccess("http://meeting.example.com/1"), {});
  assert.deepEqual(meetingAccess("https://user:pass@meeting.example.com/1"), {});
  assert.deepEqual(meetingAccess(null), {});
});

const round = (id: string, applicationId: string, scheduledAt: string | null, value: Partial<InterviewRound> = {}) =>
  ({ id, applicationId, scheduledAt, timezone: "UTC", durationMinutes: 60, status: "scheduled", ...value }) as InterviewRound;

test("interviews with other employers that overlap or follow within 30 minutes are named", () => {
  const all = [
    round("overlap", "b", "2026-12-28T06:30:00.000Z"), round("tight", "c", "2026-12-28T07:20:00.000Z"),
    round("fine", "d", "2026-12-28T07:30:00.000Z"), round("before", "e", "2026-12-28T05:00:00.000Z", { durationMinutes: 45 }),
    round("same", "a", "2026-12-28T06:00:00.000Z"), round("off", "f", "2026-12-28T06:00:00.000Z", { status: "canceled" }),
    round("open", "g", null),
  ];
  const found = interviewClashes({ applicationId: "a", scheduledAt: "2026-12-28T06:00:00.000Z", durationMinutes: 60 }, all);
  assert.deepEqual(found.map(({ interview, overlaps }) => [interview.id, overlaps]),
    [["overlap", true], ["tight", false], ["before", false]]);
  assert.deepEqual(interviewClashes({ applicationId: "a", scheduledAt: null }, all), []);
});

test("offers: the yearly amount, and what cannot be one is refused", () => {
  const offer = { ...emptyOffer(), salary: 30_000 };
  assert.equal(yearlySalary(offer), 360_000);
  assert.equal(yearlySalary({ ...offer, salaryMonths: 15.5 }), 465_000);
  assert.equal(yearlySalary({ ...offer, salary: 500_000, salaryPeriod: "year", salaryMonths: 13 }), 500_000);
  assert.equal(yearlySalary(emptyOffer()), undefined);
  assert.deepEqual(parseOffer({ ...offer, city: " 杭州 ", note: " " }), { ...offer, city: "杭州" });
  for (const wrong of [{ salary: -1 }, { salary: "3w" }, { currency: "BTC" }, { salaryPeriod: "day" }, { replyBy: "2027-02-30" },
    { decision: "maybe" }, { salaryMonths: 100 }, { extra: 1 }]) {
    assert.throws(() => parseOffer({ ...offer, ...wrong }), /./u, JSON.stringify(wrong));
  }
});
