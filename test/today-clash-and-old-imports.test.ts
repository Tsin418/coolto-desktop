/** Two interviews at one time matter more than old silence, and an imported heap of it is one sentence. */
import assert from "node:assert/strict";
import test from "node:test";

import type { InterviewRound } from "../src/tracker/child-types.js";
import { todayAgenda } from "../src/tracker/today-agenda.js";
import { arrivedTogether, DEFAULT_FOLLOW_UP_DAYS, type TodayFollowUp } from "../src/tracker/today-follow-up.js";
import type { ApplicationRecord } from "../src/tracker/types.js";

const { nextStep } = await import("../src/desktop/renderer/src/today/today-next-step.js" as string);

const NOW = new Date(2026, 11, 24, 10).getTime();
const at = (days: number, hour = 10, minute = 0) => new Date(2026, 11, 24 + days, hour, minute).toISOString();
const application = (id: string, over: Partial<ApplicationRecord> = {}) => ({
  id, companyName: id, roleName: "后端", status: "applied", appliedAt: at(-40), createdAt: at(-20), ...over,
}) as ApplicationRecord;
const interview = (id: string, scheduledAt: string, over: Partial<InterviewRound> = {}) => ({
  id, applicationId: id, roundNumber: 1, interviewType: "video", status: "scheduled", scheduledAt,
  timezone: "Asia/Shanghai", durationMinutes: 60, createdAt: at(-3), updatedAt: at(-3), ...over,
}) as InterviewRound;
const setup = { aiReady: true, hasResume: true, hasJobs: true, hasApplications: true };

function stepFor(applications: ApplicationRecord[], interviews: InterviewRound[]) {
  const agenda = todayAgenda({
    applications, jobs: [], days: DEFAULT_FOLLOW_UP_DAYS, now: NOW,
    detail: { interviews, notes: [], reminders: [], statusEvents: [] },
  });
  return { agenda, step: nextStep(agenda, setup, 0, NOW) };
}

test("interviews that overlap in the next days come before following up, with the reply that moves one", () => {
  const applications = [application("静默"), application("甲", { status: "interviewing" }), application("乙", { status: "interviewing" })];
  const { step } = stepFor(applications, [interview("甲", at(4)), interview("乙", at(4, 10, 30))]);
  assert.equal(step.title, "甲和乙的面试时间撞了");
  assert.deepEqual(step.action, { kind: "reschedule", applicationId: "乙", interviewId: "乙" });
  assert.equal(step.button, "改个时间");

  // Close together but not at once is a warning on the list, not the first thing to do.
  assert.notEqual(stepFor(applications, [interview("甲", at(4)), interview("乙", at(4, 11, 15))]).step.action.kind, "reschedule");
});

const quiet = (id: string, createdAt: string, stage: TodayFollowUp["stage"] = 0) =>
  ({ application: application(id, { createdAt }), stage, days: 40, stale: true }) as TodayFollowUp;
const second = (seconds: number) => new Date(NOW - 20 * 86_400_000 + seconds * 1_000).toISOString();

test("records that arrived in one go are told from those noted one at a time", () => {
  const imported = Array.from({ length: 12 }, (_, at) => quiet(`表${at}`, second(at)));
  const own = [quiet("自己记的", at(-12)), quiet("面过的", second(3), 2)];
  const split = arrivedTogether([...own, ...imported]);
  assert.deepEqual(split.together.map((item) => item.application.id), imported.map((item) => item.application.id));
  assert.deepEqual(split.apart.map((item) => item.application.id), ["自己记的", "面过的"]);
  // A handful is not worth folding away.
  assert.equal(arrivedTogether(imported.slice(0, 5)).together.length, 0);
});

test("a heap of old imported applications is one sentence, not a count of chores", () => {
  const many = Array.from({ length: 19 }, (_, index) => application(`表${index}`, { createdAt: second(index) }));
  assert.equal(stepFor(many, []).step.title, "导入的 19 个旧投递还没有消息");
  const mixed = stepFor([...many, application("自己记的", { createdAt: at(-12) })], []);
  assert.equal(mixed.step.title, "有 1 个投递该跟进了");
});
