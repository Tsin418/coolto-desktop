import assert from "node:assert/strict";
import test from "node:test";

import type { ApplicationNote, InterviewRound, Reminder } from "../src/tracker/child-types.js";
import { todayAgenda, type TodayJob } from "../src/tracker/today-agenda.js";
import { DEFAULT_FOLLOW_UP_DAYS } from "../src/tracker/today-follow-up.js";
import type { ApplicationRecord } from "../src/tracker/types.js";

const NOW = new Date(2026, 11, 24, 10).getTime();
const at = (days: number, hour = 10, minute = 0) => new Date(2026, 11, 24 + days, hour, minute).toISOString();

const application = (id: string, over: Partial<ApplicationRecord> = {}) => ({
  id, companyName: id, roleName: "前端", status: "applied", appliedAt: at(-1), createdAt: at(-1), ...over,
}) as ApplicationRecord;
const interview = (id: string, applicationId: string, over: Partial<InterviewRound> = {}) => ({
  id, applicationId, roundNumber: 1, scheduledAt: at(1), durationMinutes: null, status: "scheduled",
  createdAt: at(-3), updatedAt: at(-3), ...over,
}) as InterviewRound;
const note = (applicationId: string, over: Partial<ApplicationNote>) => ({
  id: "note", applicationId, interviewRoundId: null, noteType: "general", content: "", createdAt: at(-1), ...over,
}) as ApplicationNote;
const reminder = (id: string, over: Partial<Reminder> = {}) => ({
  id, applicationId: "a", title: id, remindAt: at(0, 9), status: "scheduled", ...over,
}) as Reminder;
const job = (id: string, over: Partial<TodayJob> = {}): TodayJob =>
  ({ id, title: id, company: null, createdAt: at(-1), deadline: null, ...over });

function agenda(input: {
  applications?: ApplicationRecord[]; interviews?: InterviewRound[]; notes?: ApplicationNote[];
  reminders?: Reminder[]; jobs?: TodayJob[]; statusEvents?: unknown[]; days?: typeof DEFAULT_FOLLOW_UP_DAYS;
}) {
  return todayAgenda({
    applications: input.applications ?? [], jobs: input.jobs ?? [], days: input.days ?? DEFAULT_FOLLOW_UP_DAYS, now: NOW,
    detail: {
      statusEvents: (input.statusEvents ?? []) as never, interviews: input.interviews ?? [],
      notes: input.notes ?? [], reminders: input.reminders ?? [],
    },
  });
}

test("the next seven days of interviews are listed in order, one under way included", () => {
  const result = agenda({
    applications: [application("a"), application("b"), application("gone", { status: "rejected" })],
    interviews: [
      interview("week", "a", { scheduledAt: at(7, 20) }), interview("later", "a", { scheduledAt: at(8, 9) }),
      interview("live", "b", { scheduledAt: at(0, 9, 30) }), interview("over", "b", { scheduledAt: at(0, 8) }),
      interview("off", "a", { status: "canceled" }), interview("undated", "a", { scheduledAt: null }),
      interview("lost", "gone"), interview("orphan", "deleted"),
    ],
  });
  assert.deepEqual(result.interviews.map((item) => item.interview.id), ["live", "week"]);
});

test("two interviews that leave no time between them are marked on both", () => {
  const { interviews } = agenda({
    applications: [application("a"), application("b"), application("c")],
    interviews: [
      interview("one", "a", { scheduledAt: at(1, 10) }), interview("two", "b", { scheduledAt: at(1, 11, 15) }),
      interview("three", "c", { scheduledAt: at(1, 15) }),
    ],
    notes: [note("a", { noteType: "interview", interviewRoundId: "one" })],
  });
  assert.deepEqual(interviews.map((item) => item.clash?.application.id), ["b", "a", undefined]);
  assert.equal(interviews[0]!.clash?.overlaps, false);
  assert.deepEqual(interviews.map((item) => item.prepared), [true, false, false]);
});

test("an interview that is over asks for its result until something tells it", () => {
  const past = { scheduledAt: at(-1) };
  const { results, followUps } = agenda({
    applications: [
      application("asks", { status: "interviewing", appliedAt: at(-40) }), application("moved", { status: "interviewing" }),
      application("offered", { status: "offer" }), application("old"),
    ],
    interviews: [
      interview("asks", "asks", past), interview("first", "moved", past),
      interview("second", "moved", { roundNumber: 2 }), interview("offered", "offered", past),
      interview("old", "old", { scheduledAt: at(-60) }),
    ],
    notes: [note("asks", { noteType: "interview", interviewRoundId: "asks", createdAt: at(0) })],
  });
  assert.deepEqual(results.map((item) => [item.interview.id, item.reviewed]), [["asks", true]]);
  assert.deepEqual(followUps.map((item) => item.application.id), [], "a missing result is asked before a follow-up");
});

test("reminders stay until they are ticked off, the missed ones first", () => {
  const { reminders } = agenda({
    applications: [application("a")],
    reminders: [
      reminder("tonight", { remindAt: at(0, 21) }), reminder("missed", { remindAt: at(-3) }),
      reminder("shown", { remindAt: at(-1), status: "delivered" }), reminder("tomorrow", { remindAt: at(1) }),
      reminder("done", { status: "dismissed" }), reminder("ancient", { remindAt: at(-30) }),
    ],
  });
  assert.deepEqual(reminders.map((item) => [item.reminder.id, item.late]), [["missed", true], ["shown", true], ["tonight", false]]);
});

test("an application is worth a follow-up once nothing happened for long enough at its stage", () => {
  const { followUps } = agenda({
    applications: [
      application("applied9", { appliedAt: at(-9) }), application("applied10", { appliedAt: at(-10) }),
      application("screening", { status: "screening", appliedAt: at(-30) }),
      application("interviewed", { status: "interviewing", appliedAt: at(-60) }),
      application("closed", { status: "rejected", appliedAt: at(-60) }),
      application("silent", { appliedAt: at(-31) }),
    ],
    statusEvents: [{ applicationId: "screening", occurredAt: at(-8) }],
    interviews: [interview("done", "interviewed", { scheduledAt: at(-6), status: "completed", updatedAt: at(-6) })],
  });
  assert.deepEqual(followUps.map((item) => [item.application.id, item.stage, item.days, item.stale]), [
    ["interviewed", 2, 5, false], ["screening", 1, 8, false], ["applied10", 0, 10, false], ["silent", 0, 31, true],
  ]);
});

test("saying how an interview went starts the wait again", () => {
  const { followUps } = agenda({
    applications: [application("a", { status: "interviewing", appliedAt: at(-60) }), application("b", { status: "interviewing", appliedAt: at(-60) })],
    interviews: [
      interview("just told", "a", { scheduledAt: at(-12), status: "completed", updatedAt: at(0, 9) }),
      interview("told then", "b", { scheduledAt: at(-12), status: "completed", updatedAt: at(-6) }),
    ],
  });
  assert.deepEqual(followUps.map((item) => [item.application.id, item.days]), [["b", 6]]);
});

test("an interview whose result nobody ever wrote down does not hide its application for good", () => {
  const forgotten = (days: number) => agenda({
    applications: [application("a", { status: "interviewing", appliedAt: at(-90) })],
    interviews: [interview("i", "a", { scheduledAt: at(-days) })],
  });
  const shown = (result: ReturnType<typeof agenda>) => [result.results.length, result.followUps.length];
  assert.deepEqual(shown(forgotten(40)), [1, 0]);
  assert.deepEqual(shown(forgotten(50)), [0, 1]);
  assert.equal(forgotten(50).followUps[0]!.stale, true);
});

test("a follow-up that was written, planned or changed by the user's own limits is not asked again", () => {
  const quiet = application("a", { appliedAt: at(-20) });
  const ids = (input: Parameters<typeof agenda>[0]) => agenda({ applications: [quiet], ...input }).followUps.length;
  assert.equal(ids({}), 1);
  assert.equal(ids({ notes: [note("a", { noteType: "follow_up", createdAt: at(-2) })] }), 0);
  assert.equal(ids({ notes: [note("a", { createdAt: at(-2) })] }), 1, "a note of another kind asks nobody");
  assert.equal(ids({ reminders: [reminder("r", { remindAt: at(2) })] }), 0);
  assert.equal(ids({ interviews: [interview("i", "a")] }), 0);
  assert.equal(ids({ days: { ...DEFAULT_FOLLOW_UP_DAYS, applied: 21 } }), 0);
});

test("a job whose last day is near is a deadline, one whose last day is over is neither", () => {
  const { deadlines, jobs } = agenda({
    applications: [
      application("offer", { status: "offer", offer: { replyBy: "2026-12-26", decision: "pending" } } as never),
      application("taken", { status: "offer", offer: { replyBy: "2026-12-26", decision: "accepted" } } as never),
    ],
    jobs: [
      job("older", { createdAt: at(-5) }), job("newer"), job("today", { deadline: "2026-12-24" }),
      job("over", { deadline: "2026-12-23" }), job("next month", { deadline: "2027-01-24" }),
    ],
  });
  assert.deepEqual(deadlines.map((item) => "job" in item ? item.job.id : item.application.id), ["today", "offer"]);
  assert.deepEqual(jobs.map((item) => item.id), ["newer", "next month", "older"]);
});

test("a page to book a time on is listed by itself until it is done", () => {
  const link = "https://a.example/book";
  const result = agenda({
    applications: [application("a")],
    reminders: [
      reminder("soon", { link, dueAt: at(2, 18), remindAt: at(1, 9) }), reminder("open", { link, remindAt: at(1, 9) }),
      reminder("done", { link, status: "dismissed" }),
    ],
  });
  assert.deepEqual(result.booking.map((item) => item.reminder.id), ["open", "soon"]);
  assert.deepEqual([result.deadlines, result.reminders], [[], []]);
});
