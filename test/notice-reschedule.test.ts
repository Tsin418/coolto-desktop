import assert from "node:assert/strict";
import test from "node:test";

import { readNotice } from "../src/inbox-signals/notice-reading.js";
import { SAMPLES } from "./support/reschedule-notices.js";

/** A Thursday, 10:00 in Shanghai. */
const now = Date.parse("2026-12-24T02:00:00Z");
const read = (text: string) => readNotice(text, { now, deviceZone: "Asia/Shanghai" });
const clock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

test("old and new times are told apart only where the notice says which is which", () => {
  for (const { text, to, from, shift } of SAMPLES) {
    const { update, about } = read(text);
    assert.equal(update?.interview?.startsAt ?? null, to, text);
    if (shift !== undefined) assert.equal(about.move?.shift, shift, text);
    const said = about.move?.from;
    const named = [said?.days?.length === 1 ? said.days[0] : undefined, said?.minutes && clock(said.minutes.at(-1)!)].filter(Boolean).join(" ");
    if (to !== null || shift !== undefined) assert.equal(named || undefined, from, text);
  }
});

test("what is not certain says why, and never takes the old time for the new one", () => {
  for (const [text, doubt] of [
    ["【星河科技】原定于12月28日14:00的面试需要改期，新时间另行通知。", "old"],
    ["【星河科技】因会议冲突，需要推迟12月28日14:00的面试，新时间另行通知。", "old"],
    ["【星河科技】12月28日14:00面试需改期，请等待通知。", "old"],
    ["Your interview scheduled for Dec 28 at 2pm needs to be rescheduled. Northwind", "old"],
    ["We need to reschedule your interview originally planned for Dec 28 at 2pm. We will follow up with a new time.", "old"],
    ["【星河科技】抱歉，您12月28日14:00的面试，因面试官出差需要推迟。", "old"],
    ["【星河科技】12月28日14:00的面试恐怕要改期了", "old"],
    ["Hi, about the interview on Dec 28 at 2pm, we have to reschedule. Northwind", "old"],
    ["Unfortunately we must postpone your interview on Dec 28 at 2pm. Northwind", "old"],
    ["【星河科技】原面试时间：12月28日14:00\n新面试时间：待定", "old"],
    ["【星河科技】原定下午两点的面试改到4点。", "ampm"],
    ["【星河科技】原定12月28日14:00的面试改到次日16:30。", "sides"],
    ["【星河科技】面试推迟一小时，15:00开始。", "sides"],
    ["【星河科技】原定12月28日14:00的面试推迟一小时，现改为16:00。", "sides"],
    ["Your interview has been moved forward by one hour.", "sides"],
  ] as const) {
    assert.deepEqual([read(text).update, read(text).doubt], [null, doubt], text);
  }
});

test("words about arriving early or the place do not move an interview", () => {
  for (const text of [
    "【星河科技】邀请您12月28日14:00参加面试，请提前30分钟到场。",
    "【星河科技】邀请您12月28日14:00参加面试，从14:00开始签到。",
    "【星河科技】邀请您12月28日14:00参加面试，会议号另行通知。",
  ]) {
    const { update, about } = read(text);
    assert.deepEqual([update?.change, update?.interview?.startsAt, about.move], ["interview_invited", "2026-12-28T14:00", undefined], text);
  }
  assert.equal(read("【星河科技】原定下周一下午2点的面试，改为下周三同一时间。").update?.interview?.startsAt, "2026-12-30T14:00");
});
