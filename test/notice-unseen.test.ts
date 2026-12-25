import assert from "node:assert/strict";
import test from "node:test";

import { readNotice } from "../src/inbox-signals/notice-reading.js";
import { CANCELED, INVITED, MOVED_TO, NOT_CANCELED, NOT_MOVED } from "./support/unseen-notices.js";

/** A Thursday, 10:00 in Shanghai. */
const read = (text: string) => readNotice(text, { now: Date.parse("2026-12-24T02:00:00Z"), deviceZone: "Asia/Shanghai" });

test("what is only asked for, planned, refused, or about something else moves no interview", () => {
  const wrong = NOT_MOVED.flatMap(([doubt, text]) => {
    const { update, doubt: got } = read(text);
    return update === null && got === doubt ? [] : [{ text, change: update?.change, at: update?.interview?.startsAt, got }];
  });
  assert.deepEqual(wrong, []);
});

test("a moved interview is read at its new time, whoever writes and in whichever order", () => {
  const wrong = MOVED_TO.flatMap(([startsAt, text]) => {
    const { update, about } = read(text);
    // An amount alone is added to the saved interview later on; these name the old time too.
    return update?.change === "interview_changed" && update.interview?.startsAt === startsAt
      ? [] : [{ text, startsAt, change: update?.change, at: update?.interview?.startsAt, shift: about.move?.shift }];
  });
  assert.deepEqual(wrong, []);
});

test("an invitation that explains how to reschedule or cancel is an invitation", () => {
  const wrong = INVITED.flatMap((text) => {
    const { update } = read(text);
    return update?.change === "interview_invited" && update.interview?.startsAt === "2026-12-28T14:00" ? [] : [{ text, update }];
  });
  assert.deepEqual(wrong, []);
});

test("an interview is canceled only when the notice says that it has happened", () => {
  assert.deepEqual(CANCELED.filter((text) => read(text).update?.change !== "interview_canceled"), []);
  assert.deepEqual(NOT_CANCELED.filter((text) => read(text).update !== null), []);
});

test("a time zone beside the new time counts for it", () => {
  for (const [text, startsAt, timezone] of [
    ["面试时间由12月28日9:00改到12月29日9:00（纽约时间）", "2026-12-29T09:00", "America/New_York"],
    ["Interview moved: old slot Mon 28 Dec 09:00 (London), new slot Tue 29 Dec 09:00 (London).", "2026-12-29T09:00", "Europe/London"],
    ["Your interview has been rescheduled. New time: Tue, Dec 29, 9:00 AM PST. Previous time: Mon, Dec 28, 11:00 AM PST.", "2026-12-29T09:00", "America/Los_Angeles"],
  ] as const) {
    const { update } = read(text);
    assert.deepEqual([update?.interview?.startsAt, update?.interview?.timezone], [startsAt, timezone], text);
  }
});
