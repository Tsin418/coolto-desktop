import assert from "node:assert/strict";
import test from "node:test";

import type { InterviewRound, Reminder } from "../src/tracker/child-types.js";
import { interviewNoticeText } from "../src/tracker/interview-notice-text.js";
import { interviewNotice, interviewReminders, needsResult } from "../src/tracker/interview-reminders.js";
import type { ApplicationStatus } from "../src/tracker/types.js";

const HOUR = 3_600_000;
const START = Date.parse("2026-12-28T06:00:00.000Z");
const SAVED = "2026-12-20T02:00:00.000Z";

function interview(over: Partial<InterviewRound> = {}): InterviewRound {
  return {
    id: "iv", applicationId: "app", roundNumber: 1, interviewType: "video",
    scheduledAt: new Date(START).toISOString(), timezone: "Asia/Shanghai", durationMinutes: 60,
    locationOrLink: null, interviewer: null, status: "scheduled", entityVersion: 1,
    createdAt: SAVED, updatedAt: SAVED, deletedAt: null, syncStatus: "clean", ...over,
  };
}
function manual(over: Partial<Reminder>): Reminder {
  return {
    id: "r", applicationId: "app", interviewRoundId: "iv", title: "带上作品集", remindAt: SAVED, status: "scheduled",
    deliveredAt: null, entityVersion: 1, createdAt: SAVED, updatedAt: SAVED, deletedAt: null, syncStatus: "clean", ...over,
  };
}
function due(now: number, options: {
  interviews?: InterviewRound[]; reminders?: Reminder[]; status?: ApplicationStatus; muted?: string[];
} = {}): string[] {
  return interviewReminders({
    interviews: options.interviews ?? [interview()], reminders: options.reminders ?? [], now,
    statusOf: () => options.status ?? "interviewing", muted: new Set(options.muted ?? []),
  }).map((item) => `${item.id} ${item.remindAt}`);
}

test("an interview is announced a day and an hour ahead without any reminder record", () => {
  assert.deepEqual(due(START - 48 * HOUR), [
    "interview:iv:1440 2026-12-27T06:00:00.000Z", "interview:iv:60 2026-12-28T05:00:00.000Z",
  ]);
  assert.deepEqual(interviewNotice("interview:iv:60"), { interviewId: "iv", kind: "ahead" });
  assert.equal(interviewNotice("0190-user-made"), undefined);
});

test("moving the interview moves its reminders, and one that is off has none", () => {
  const moved = interview({ scheduledAt: new Date(START + 72 * HOUR).toISOString() });
  assert.equal(due(START, { interviews: [moved] })[0], "interview:iv:1440 2026-12-30T06:00:00.000Z");
  for (const over of [{ status: "canceled" }, { status: "completed" }, { scheduledAt: null }] as const) {
    assert.deepEqual(due(START - 48 * HOUR, { interviews: [interview(over)] }), []);
  }
  assert.deepEqual(due(START - 48 * HOUR, { muted: ["iv"] }), []);
  assert.deepEqual(due(START - 48 * HOUR, { status: "rejected" }), []);
});

test("an app that was closed says one thing about an interview, not one per reminder", () => {
  assert.deepEqual(due(START - 20 * HOUR), [
    "interview:iv:1440 2026-12-27T06:00:00.000Z", "interview:iv:60 2026-12-28T05:00:00.000Z",
  ]);
  assert.deepEqual(due(START - HOUR / 2), ["interview:iv:60 2026-12-28T05:00:00.000Z"]);
  assert.deepEqual(due(START + HOUR / 4), ["interview:iv:60 2026-12-28T05:00:00.000Z"], "it is still under way");
});

test("saving an interview for this afternoon does not remind of it at once", () => {
  const updatedAt = new Date(START - 5 * HOUR).toISOString();
  assert.deepEqual(due(START - 5 * HOUR + 1, { interviews: [interview({ updatedAt })] }),
    ["interview:iv:60 2026-12-28T05:00:00.000Z"]);
});

test("a reminder the user set at about the same time replaces the automatic one", () => {
  const reminders = [manual({ remindAt: new Date(START - HOUR - 10 * 60_000).toISOString() })];
  assert.deepEqual(due(START - 48 * HOUR, { reminders }), ["interview:iv:1440 2026-12-27T06:00:00.000Z"]);
  assert.equal(due(START - 48 * HOUR, { reminders: [{ ...reminders[0]!, status: "canceled" }] }).length, 2);
});

test("an earlier automatic one is not told next to a later one of the user", () => {
  const reminders = [manual({ remindAt: new Date(START - 3 * HOUR).toISOString() })];
  assert.deepEqual(due(START - 2 * HOUR, { reminders }), ["interview:iv:60 2026-12-28T05:00:00.000Z"]);
  assert.equal(due(START - 4 * HOUR, { reminders }).length, 2, "it is still to come");
});

test("an hour after the end the result is asked for once, unless it is known by then", () => {
  assert.deepEqual(due(START + 3 * HOUR), ["interview:iv:result 2026-12-28T08:00:00.000Z"]);
  assert.deepEqual(due(START + 3 * HOUR, { status: "offer" }), []);
  const next = interview({ id: "iv2", roundNumber: 2, scheduledAt: new Date(START + 90 * HOUR).toISOString() });
  assert.deepEqual(due(START + 3 * HOUR, { interviews: [interview(), next] })
    .filter((item) => item.startsWith("interview:iv:")), [], "a second round answers it");
  assert.equal(needsResult(interview(), [], "interviewing", START), false, "it has only just begun");
  // A past interview written down later is history, not news.
  const late = interview({ updatedAt: new Date(START + 30 * HOUR).toISOString() });
  assert.deepEqual(due(START + 31 * HOUR, { interviews: [late] }), []);
});

test("the notification names the company, the round and the time", () => {
  const at = new Date(2026, 11, 28, 14, 0).getTime();
  const text = (hoursAhead: number, language: "zh-CN" | "en-US" = "zh-CN", kind: "ahead" | "result" = "ahead") =>
    interviewNoticeText({
      kind, language, now: at - hoursAhead * HOUR,
      interview: { roundNumber: 2, interviewType: "video", scheduledAt: new Date(at).toISOString() },
      application: { companyName: "星河科技", roleName: "前端工程师" },
    });
  assert.equal(text(24).title, "明天 14:00 面试");
  assert.equal(text(6).title, "今天 14:00 面试");
  assert.equal(text(1).title, "还有 60 分钟面试");
  assert.equal(text(-0.2).title, "面试已经开始了");
  assert.match(text(24).body, /^星河科技 · 前端工程师\n第 2 轮 · 视频面试 · 12月28日.*14:00$/u);
  assert.equal(text(-2, "zh-CN", "result").title, "面试结束了，结果怎么样？");
  assert.match(text(24, "en-US").title, /^Interview tomorrow at 2:00\sPM$/u);
  assert.match(text(24, "en-US").body, /Round 2 · video interview/u);
});
