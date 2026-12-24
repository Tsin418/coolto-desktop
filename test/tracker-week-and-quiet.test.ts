import assert from "node:assert/strict";
import test from "node:test";

import type { ApplicationRecord, InterviewRound, Reminder } from "../src/desktop/shared/types.js";
import { weekAgenda, weekAnchor } from "../src/desktop/renderer/src/tracker/week-agenda.js";
import { quietApplications } from "../src/tracker/quiet-applications.js";

process.env.TZ = "Asia/Shanghai";
const app = (id: string, value: Partial<ApplicationRecord> = {}) => ({
  id, companyName: id, roleName: "BE", status: "applied", appliedAt: "2026-11-01T02:00:00.000Z",
  createdAt: "2026-11-01T02:00:00.000Z", ...value,
}) as ApplicationRecord;
const round = (id: string, applicationId: string, scheduledAt: string | null, value: Partial<InterviewRound> = {}) =>
  ({ id, applicationId, scheduledAt, timezone: "Asia/Shanghai", durationMinutes: 60, status: "scheduled", ...value }) as InterviewRound;
const reminder = (id: string, applicationId: string, remindAt: string, status = "scheduled") =>
  ({ id, applicationId, remindAt, status, title: id }) as Reminder;

test("a week starts on Monday, also when today is Sunday", () => {
  const sunday = new Date(2026, 11, 27, 23, 30).getTime();
  assert.deepEqual([0, 1, -1].map((weeks) => weekAnchor(sunday, weeks).toLocaleDateString("sv-SE")),
    ["2026-12-21", "2026-12-28", "2026-12-14"]);
  assert.equal(weekAnchor(new Date(2026, 11, 28).getTime(), 0).toLocaleDateString("sv-SE"), "2026-12-28");
});

test("the week lists interviews and reminders by day and hour, nothing from outside it", () => {
  const start = weekAnchor(new Date(2026, 11, 24, 12).getTime(), 0);
  const days = weekAgenda(start, [app("a"), app("b")], [
    round("late", "a", "2026-12-24T08:00:00.000Z"), round("early", "b", "2026-12-24T02:00:00.000Z"),
    round("next-week", "a", "2026-12-27T16:00:00.000Z"), round("last-minute", "a", "2026-12-27T15:59:00.000Z"),
    round("open", "a", null), round("off", "a", "2026-12-24T02:00:00.000Z", { status: "canceled" }),
    round("gone", "deleted", "2026-12-24T02:00:00.000Z"),
  ], [reminder("call", "a", "2026-12-24T03:00:00.000Z"), reminder("done", "a", "2026-12-24T03:00:00.000Z", "dismissed")]);
  assert.deepEqual(days.map((day) => [day.dateKey, day.items.map((item) => item.id)]),
    [["2026-12-24", ["early", "call", "late"]], ["2026-12-27", ["last-minute"]]]);
});

test("only applications without any step for 30 days count as silent", () => {
  const now = Date.parse("2026-12-24T00:00:00.000Z");
  const applications = [
    app("silent"), app("new", { appliedAt: "2026-12-20T00:00:00.000Z" }), app("moved", { status: "screening" }),
    app("met"), app("arranging"), app("canceled"), app("offer", { status: "offer" }), app("closed", { status: "rejected" }),
  ];
  const quiet = quietApplications(applications,
    [{ applicationId: "moved", occurredAt: "2026-12-10T00:00:00.000Z" }] as never,
    [round("1", "met", "2026-12-15T00:00:00.000Z"), round("2", "arranging", null),
      round("3", "canceled", "2026-12-15T00:00:00.000Z", { status: "canceled" })], now);
  assert.deepEqual(quiet.map((item) => item.id), ["silent", "canceled"]);
});

test("marking silent applications and taking it back leaves them silent", () => {
  const now = Date.parse("2026-12-24T00:00:00.000Z");
  const step = (id: string, fromStatus: string, toStatus: string, correction = false) => ({
    id, applicationId: "silent", fromStatus, toStatus, createdAt: `2026-12-23T00:00:0${id}.000Z`,
    occurredAt: `2026-12-23T00:00:0${id}.000Z`, ...correction ? { correction: true } : {},
  });
  const undone = [step("1", "applied", "no_response"), step("2", "no_response", "applied", true)];
  assert.equal(quietApplications([app("silent")], undone as never, [], now).length, 1);
  const corrected = [step("1", "applied", "interviewing"), step("2", "interviewing", "screening", true)];
  assert.equal(quietApplications([app("silent", { status: "screening" })], corrected as never, [], now).length, 0);
});
