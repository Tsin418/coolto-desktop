import assert from "node:assert/strict";
import test from "node:test";

import { applicationStats, rate } from "../src/tracker/application-stats.js";
import type { ApplicationStatusEvent, InterviewRound } from "../src/tracker/child-types.js";
import { jobsToApply } from "../src/tracker/to-apply.js";
import type { ApplicationRecord, ApplicationStatus } from "../src/tracker/types.js";

const NOW = Date.parse("2026-12-24T12:00:00.000Z");
function application(id: string, value: Partial<ApplicationRecord> = {}): ApplicationRecord {
  return {
    id, jdId: null, resumeId: null, resumeFileId: null, resumeTitleSnapshot: null,
    deliveryMethod: "manual", targetUrl: null, status: "applied",
    appliedAt: "2026-12-23T04:00:00.000Z", createdAt: "2026-12-23T04:00:00.000Z", ...value,
  } as ApplicationRecord;
}
function steps(applicationId: string, ...path: Array<ApplicationStatus | [ApplicationStatus, "correction"]>) {
  let fromStatus: ApplicationStatus = "applied";
  return path.map((step, index): ApplicationStatusEvent => {
    const toStatus = typeof step === "string" ? step : step[0];
    const event = {
      id: `${applicationId}-${index}`, applicationId, fromStatus, toStatus,
      createdAt: new Date(NOW + index * 1_000).toISOString(),
      ...typeof step === "string" ? {} : { correction: true as const },
    } as ApplicationStatusEvent;
    fromStatus = toStatus;
    return event;
  });
}

test("an application refused after an interview still had the interview", () => {
  const stats = applicationStats([
    application("a", { status: "rejected" }), application("b", { status: "no_response" }),
    application("c", { status: "offer" }), application("d"),
  ], [
    ...steps("a", "screening", "interviewing", "rejected"), ...steps("b", "interviewing", "no_response"),
    ...steps("c", "offer"),
  ], [], NOW);
  assert.deepEqual([stats.total, stats.replied, stats.interviewed, stats.offers, stats.rejected], [4, 3, 3, 1, 1]);
});

test("a status set by mistake and corrected does not count", () => {
  const stats = applicationStats([application("a", { status: "screening" })],
    steps("a", "interviewing", ["screening", "correction"]), [], NOW);
  assert.deepEqual([stats.replied, stats.interviewed], [1, 0]);
});

test("an arranged interview counts even when the status was never moved; a canceled one does not", () => {
  const round = (applicationId: string, status: InterviewRound["status"]) =>
    ({ applicationId, status }) as InterviewRound;
  const stats = applicationStats([application("a"), application("b")], [],
    [round("a", "scheduled"), round("b", "canceled")], NOW);
  assert.deepEqual([stats.replied, stats.interviewed], [1, 1]);
});

test("channels are websites, or the people who passed the resume on", () => {
  const { channels } = applicationStats([
    application("a", { deliveryMethod: "platform_chat", targetUrl: "https://www.zhipin.com/job/1" }),
    application("b", { deliveryMethod: "form_fill", targetUrl: "https://zhipin.com/job/2", status: "screening" }),
    application("c", { deliveryMethod: "referral", targetUrl: "https://zhipin.com/job/3" }),
    application("d", { deliveryMethod: "manual" }),
  ], [], [], NOW);
  assert.deepEqual(channels.map(({ site, method, total, replied }) => [site ?? method, total, replied]),
    [["BOSS 直聘", 2, 1], ["manual", 1, 0], ["referral", 1, 0]]);
});

test("resumes are told apart by the resume, not by its title; none is a group of its own", () => {
  const { resumes } = applicationStats([
    application("a", { resumeId: "r1", resumeTitleSnapshot: "旧名称", createdAt: "2026-12-01T00:00:00.000Z" }),
    application("b", { resumeId: "r1", resumeTitleSnapshot: "新名称" }),
    application("c", { resumeId: "r2", resumeTitleSnapshot: "新名称" }), application("d"),
  ], [], [], NOW);
  assert.deepEqual(resumes.map(({ resume, total }) => [resume, total]),
    [["新名称", 2], [null, 1], ["新名称", 1]]);
});

test("this week starts on the user's own Monday, and few applications give no rate", () => {
  const zone = process.env.TZ;
  process.env.TZ = "Asia/Shanghai";
  try {
    // Monday 07:00 in Shanghai is still Sunday in UTC.
    const stats = applicationStats([
      application("a", { appliedAt: "2026-12-20T23:00:00.000Z" }),
      application("b", { appliedAt: "2026-12-20T15:59:00.000Z" }),
    ], [], [], NOW);
    assert.equal(stats.thisWeek, 1);
  } finally { if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone; }
  assert.equal(rate(1, 4), null);
  assert.equal(rate(2, 6), 33);
});

test("jobs to apply for are the saved ones without an application, the newest first", () => {
  const job = (id: string, savedAt: string, archived?: true) =>
    ({ id, title: id, savedAt, ...archived ? { archived } : {} });
  assert.deepEqual(jobsToApply([
    job("old", "2026-12-01"), job("new", "2026-12-20"), job("applied", "2026-12-21"),
    job("away", "2026-12-22", true),
  ], [{ jdId: "applied" }, { jdId: null }]).map((item) => item.id), ["new", "old"]);
});

test("a step that was taken back is as if it never happened", () => {
  const undone = applicationStats([application("a", { status: "no_response" })],
    steps("a", "no_response", "screening", ["no_response", "correction"]), [], NOW);
  assert.equal(undone.replied, 0);
  const reset = applicationStats([application("a")],
    steps("a", "screening", "interviewing", ["applied", "correction"]), [], NOW);
  assert.deepEqual([reset.replied, reset.interviewed], [0, 0], "it was still at the start all along");
  const kept = applicationStats([application("a", { status: "interviewing" })],
    steps("a", "interviewing", "interviewing", "offer", ["interviewing", "correction"]), [], NOW);
  assert.deepEqual([kept.interviewed, kept.offers], [1, 0]);
});

test("a test sent to every applicant is an answer, not an interview", () => {
  const test = { applicationId: "a", status: "scheduled", interviewType: "assessment" } as InterviewRound;
  const stats = applicationStats([application("a")], [], [test], NOW);
  assert.deepEqual([stats.replied, stats.interviewed], [1, 0]);
});

test("an application without a date of sending counts in no week", () => {
  const now = Date.now();
  const stats = applicationStats([
    { id: "a", appliedAt: null, createdAt: new Date(now).toISOString(), status: "applied", deliveryMethod: "other" },
    { id: "b", appliedAt: new Date(now).toISOString(), createdAt: new Date(now).toISOString(), status: "applied", deliveryMethod: "other" },
  ] as never, [], [], now);
  assert.deepEqual([stats.total, stats.thisWeek], [2, 1]);
});

test("the funnel tells tests from talks, and after which step a refusal came", () => {
  const sent = { applicationId: "a", status: "completed", interviewType: "assessment" } as InterviewRound;
  const pushed = steps("b", "interviewing", "rejected").map((event, index) => index ? event
    : { ...event, reason: "请于12月27日参加在线笔试" });
  const stats = applicationStats([
    application("a", { status: "rejected" }), application("b", { status: "rejected" }),
    application("c", { status: "rejected" }), application("d", { status: "rejected" }),
  ], [...steps("a", "interviewing", "rejected"), ...pushed, ...steps("d", "interviewing", "rejected")], [sent], NOW);
  assert.deepEqual([stats.interviewed, stats.funnel.tested], [1, 2], "old records moved on by a test count right");
  assert.deepEqual(stats.funnel.refusedAfter, { resume: 1, test: 2, interview: 1 });
});

test("a company's own page is told by the company, not by its address", () => {
  const { channels } = applicationStats([
    application("a", { deliveryMethod: "form_fill", targetUrl: "https://beichen.zhiye.com/jobs/1", companyName: "北辰科技" }),
  ], [], [], NOW);
  assert.deepEqual(channels.map(({ site }) => site), ["北辰科技"]);
});

test("a test that only has a last day counts in the funnel, though the application stood at 筛选沟通 already", () => {
  const due = (applicationId: string, title: string) => ({ applicationId, title, dueAt: "2026-12-27T10:00:00Z" });
  const { funnel, interviewed } = applicationStats([
    application("a", { status: "screening" }), application("b", { status: "screening" }), application("c", { status: "screening" }),
  ], ["a", "b", "c"].flatMap((id) => steps(id, "screening")), [], NOW,
  [due("a", "完成笔试 · 2026-12-27 18:00"), due("b", "Complete the written test · 2026-12-27 18:00"), due("c", "回复对方 · 2026-12-27")]);
  assert.deepEqual([funnel.tested, interviewed], [2, 0]);
});

test("the user who moves an application to 面试 by hand after its test had an interview, noted down or not", () => {
  const sent = (applicationId: string, createdAt: string) =>
    ({ applicationId, status: "completed", interviewType: "assessment", createdAt }) as InterviewRound;
  const moved = (applicationId: string) => steps(applicationId, "screening", "interviewing");
  const { interviewed, funnel } = applicationStats([application("a", { status: "interviewing" }), application("b", { status: "interviewing" })],
    [...moved("a"), ...moved("b")], [sent("a", "2026-12-22T04:00:00.000Z"), sent("b", new Date(NOW).toISOString())], NOW);
  assert.deepEqual([interviewed, funnel.tested], [1, 2], "what was moved on together with the test, as Coolto used to do, still does not count");
});
