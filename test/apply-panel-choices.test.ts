import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";

import type { JobRepositorySnapshot } from "../src/desktop/shared/types.js";
import { applyResumeOptions, chosenResume } from "../src/desktop/renderer/src/apply/apply-resume-options.js";
import { appliedRecord, daysLeft, DELIVERY_METHODS, suggestedWay } from "../src/desktop/renderer/src/apply/apply-ways.js";

const NOTHING = { email: null, mailSubject: null, attachmentName: null, deadline: null };

function resume(id: string, kind: string, updatedAt: string, cloud: object = {}) {
  return {
    resumeId: id, kind, primaryJd: kind === "generic" ? { state: "empty" } : { state: "linked", id: "other", title: "别的岗位" },
    entry: { displayTitle: id, cloud: { status: "active", qualityStatus: "passed", updatedAt, ...cloud } },
  };
}

function snapshot(files: object[] = []): JobRepositorySnapshot {
  return {
    jds: [{ id: "jd", targetedResumeIds: ["own-old", "own-new"] }],
    resumes: [
      resume("general", "generic", "2026-05"), resume("other", "targeted", "2026-09"), resume("own-old", "targeted", "2026-01"),
      resume("own-new", "targeted", "2026-08"), resume("gone", "generic", "2026-10", { status: "archived" }),
      { ...resume("draft", "local_only", "2026-11"), resumeId: null },
    ],
    deliveryResumeFiles: files,
  } as unknown as JobRepositorySnapshot;
}

test("the resume for this job comes first, then the user's main file, then a general one", () => {
  const files = [
    { id: "b", title: "b", slot: 2, preferred: false }, { id: "a", title: "a", slot: 1, preferred: true },
    { id: "old", title: "old", slot: null, preferred: false },
  ];
  const options = applyResumeOptions(snapshot(files), "jd");
  assert.deepEqual(options.map(({ value }) => value),
    ["library:own-new", "library:own-old", "file:a", "library:general", "file:b", "library:other"]);
  assert.equal(options.at(-1)!.forJob, "别的岗位");
  assert.equal(chosenResume(options, null)!.value, "library:own-new");
  assert.equal(chosenResume(options, { kind: "file", id: "b" })!.value, "file:b");
  assert.equal(chosenResume(options, { kind: "file", id: "deleted" })!.value, "library:own-new");
});

test("a resume written for another job is never taken by itself", () => {
  const only = { ...snapshot(), jds: [], resumes: snapshot().resumes.slice(1, 2) } as unknown as JobRepositorySnapshot;
  const options = applyResumeOptions(only, "jd");
  assert.equal(options.length, 1);
  assert.equal(chosenResume(options, null), undefined);
});

test("the way is the one the posting asks for", () => {
  const way = (sourceUrl: string | null, email: string | null = null) => suggestedWay({ sourceUrl, delivery: { ...NOTHING, email } });
  assert.equal(way("https://www.zhipin.com/job_detail/1.html"), "chat");
  assert.equal(way("https://jobs.example.com/1", "hr@example.com"), "email");
  assert.equal(way("https://jobs.example.com/1"), "web");
  assert.equal(way("https://notzhipin.com.evil.example/1"), "web");
  assert.equal(way(null), "web", "a greeting needs a sign of a chat platform");
});

test("the record holds the job, the resume that was sent, the way, the page and the time", () => {
  const jd = { id: "jd", title: "产品经理", company: "星河", targetRole: null, sourceUrl: "https://jobs.example.com/1" };
  const now = new Date("2026-12-24T03:00:00.000Z");
  assert.deepEqual(appliedRecord(jd, "email", { kind: "file", id: "f" }, now), {
    jdId: "jd", companyName: "星河", roleName: "产品经理", resumeFileId: "f", deliveryMethod: "email_fill",
    targetUrl: "https://jobs.example.com/1", appliedAt: "2026-12-24T03:00:00.000Z", source: "manual",
  });
  assert.equal("resumeId" in appliedRecord(jd, "web", undefined, now), false);
});

test("once the tracker has names for the other ways, the record uses them", () => {
  if (!existsSync("src/tracker/delivery-method.ts")) return;
  assert.deepEqual([DELIVERY_METHODS.chat, DELIVERY_METHODS.referral, DELIVERY_METHODS.offline], ["platform_chat", "referral", "offline"]);
});

test("the last day itself still counts", () => {
  const now = new Date(2026, 11, 24, 23, 30);
  assert.deepEqual(["2026-12-24", "2026-12-25", "2026-12-20"].map((day) => daysLeft(day, now)), [0, 1, -4]);
});
