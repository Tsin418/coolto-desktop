import assert from "node:assert/strict";
import test from "node:test";

import { applicationStats } from "../src/tracker/application-stats.js";
import { todayAgenda } from "../src/tracker/today-agenda.js";
import { DEFAULT_FOLLOW_UP_DAYS } from "../src/tracker/today-follow-up.js";
import { offerWrapUp } from "../src/tracker/offer-wrap-up.js";

const NOW = new Date(2026, 11, 23, 9, 0).getTime();
const at = (days: number) => new Date(NOW + days * 86_400_000).toISOString();
const application = (id: string, over: Record<string, unknown> = {}) => ({
  id, companyName: id, roleName: "数据分析师", status: "applied", appliedAt: at(-20), createdAt: at(-20),
  updatedAt: at(-1), offer: null, deliveryMethod: "manual", targetUrl: null, resumeId: null, ...over,
}) as any;
const interview = (id: string, applicationId: string, over: Record<string, unknown> = {}) => ({
  id, applicationId, roundNumber: 1, interviewType: "video", scheduledAt: at(2), durationMinutes: 60,
  status: "scheduled", timezone: "Asia/Shanghai", createdAt: at(-1), updatedAt: at(-1), ...over,
}) as any;
const accepted = () => application("云帆", { status: "offer", offer: { decision: "accepted" }, updatedAt: at(-1) });
const agenda = (applications: any[], interviews: any[] = []) => todayAgenda({
  applications, jobs: [], days: DEFAULT_FOLLOW_UP_DAYS, now: NOW,
  detail: { statusEvents: [], interviews, notes: [], reminders: [] },
});

test("after an offer is accepted, the other offers and interviews are listed and nothing is chased", () => {
  const found = agenda([accepted(), application("星河", { status: "offer", offer: { decision: "pending" } }),
    application("远山", { status: "interviewing" }), application("晴川")], [interview("i", "远山")]);
  assert.deepEqual(found.wrapUp?.offers.map((item) => item.id), ["星河"]);
  assert.deepEqual(found.wrapUp?.interviews.map((item) => item.interview.id), ["i"]);
  assert.deepEqual(found.followUps, []);
});

test("an interview listed to be wrapped up is not listed a second time, unless it is today", () => {
  const found = agenda([accepted(), application("远山", { status: "interviewing" })],
    [interview("later", "远山"), interview("today", "远山", { roundNumber: 2, scheduledAt: new Date(NOW + 3_600_000 * 3).toISOString() })]);
  assert.deepEqual(found.wrapUp?.interviews.map((item) => item.interview.id), ["today", "later"]);
  assert.deepEqual(found.interviews.map((item) => item.interview.id), ["today"]);
});

test("an application sent after the acceptance starts a new search and is followed up as before", () => {
  const later = application("新公司", { appliedAt: new Date(NOW - 12 * 86_400_000).toISOString() });
  const found = agenda([application("云帆", { status: "offer", offer: { decision: "accepted" }, updatedAt: at(-15) }), later]);
  assert.deepEqual(found.followUps.map((item) => item.application.id), ["新公司"]);
  assert.equal(found.wrapUp, undefined);
});

test("nothing is wrapped up while no offer is accepted", () => {
  assert.equal(offerWrapUp([application("星河", { status: "offer", offer: { decision: "pending" } })], [], NOW), undefined);
});

test("the week's count of answers includes those to applications sent long ago", () => {
  const stats = applicationStats(
    [application("a"), application("b"), application("c")],
    [{ id: "e", applicationId: "a", fromStatus: "applied", toStatus: "rejected", occurredAt: at(-1) },
      { id: "f", applicationId: "b", fromStatus: "applied", toStatus: "no_response", occurredAt: at(-1) }] as any,
    [interview("i", "c", { createdAt: at(-9) })], NOW,
  );
  assert.equal(stats.heardThisWeek, 1);
});
