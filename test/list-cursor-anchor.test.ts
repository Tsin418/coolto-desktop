import assert from "node:assert/strict";
import test from "node:test";

import type { ExperienceDetail, JdRecord } from "../src/api/types.js";
import { filterApplications } from "../src/desktop/main/application-library/application-sync-mapping.js";
import { filterExperiences } from "../src/desktop/main/experience-library/experience-search.js";
import { filterJds } from "../src/desktop/main/jd-library/jd-sync-mapping.js";
import type { ApplicationRecord } from "../src/tracker/types.js";

const at = (day: number) => `2026-07-${String(day).padStart(2, "0")}T00:00:00.000Z`;
const ids = (items: Array<{ id: string }>) => items.map((item) => item.id);

test("experience search resumes after an edited page-1 anchor", () => {
  const all = [5, 4, 3, 2, 1].map((day) => experience(`e${day}`, at(day)));
  const first = filterExperiences(all, { limit: 2 });
  assert.deepEqual(ids(first.items), ["e5", "e4"]);
  // The anchor (e4) is edited between page loads: it moves to the top.
  const edited = all.map((item) => item.id === "e4" ? { ...item, updatedAt: at(9) } : item);
  const second = filterExperiences(edited, { limit: 2, cursor: first.nextCursor! });
  assert.deepEqual(ids(second.items), ["e3", "e2"]);
  assert.ok(second.nextCursor);
  const third = filterExperiences(edited, { limit: 2, cursor: second.nextCursor! });
  assert.deepEqual(ids(third.items), ["e1"]);
  assert.equal(third.nextCursor, null);
});

test("experience search resumes after the anchor is archived or deleted", () => {
  const all = [5, 4, 3, 2, 1].map((day) => experience(`e${day}`, at(day)));
  const first = filterExperiences(all, { limit: 2 });
  const archived = all.map((item) => item.id === "e4" ? { ...item, status: "archived" as const } : item);
  assert.deepEqual(
    ids(filterExperiences(archived, { limit: 2, cursor: first.nextCursor! }).items),
    ["e3", "e2"],
  );
  const deleted = all.filter((item) => item.id !== "e4");
  assert.deepEqual(
    ids(filterExperiences(deleted, { limit: 2, cursor: first.nextCursor! }).items),
    ["e3", "e2"],
  );
});

test("experience search breaks updatedAt ties by id after a missing anchor", () => {
  const same = at(3);
  const all = ["d", "c", "b", "a"].map((id) => experience(id, same));
  const first = filterExperiences(all, { limit: 2 });
  assert.deepEqual(ids(first.items), ["d", "c"]);
  const deleted = all.filter((item) => item.id !== "c");
  assert.deepEqual(
    ids(filterExperiences(deleted, { limit: 2, cursor: first.nextCursor! }).items),
    ["b", "a"],
  );
});

test("application list resumes after the anchor changes status or is edited", () => {
  const all = [5, 4, 3, 2, 1].map((day) => application(`a${day}`, at(day)));
  const first = filterApplications(all, { limit: 2, status: "applied" });
  assert.deepEqual(ids(first.items), ["a5", "a4"]);
  const transitioned = all.map((item) => item.id === "a4"
    ? { ...item, status: "screening" as const, updatedAt: at(9) }
    : item);
  const second = filterApplications(transitioned, {
    limit: 2, status: "applied", cursor: first.nextCursor!,
  });
  assert.deepEqual(ids(second.items), ["a3", "a2"]);
  const unfiltered = filterApplications(transitioned, { limit: 2, cursor: first.nextCursor! });
  assert.deepEqual(ids(unfiltered.items), ["a3", "a2"]);
});

test("JD list resumes after the anchor is edited or deleted", () => {
  const all = [5, 4, 3, 2, 1].map((day) => jd(`j${day}`, at(day)));
  const first = filterJds(all, { limit: 2 });
  assert.deepEqual(ids(first.items), ["j5", "j4"]);
  const edited = all.map((item) => item.id === "j4" ? { ...item, updatedAt: at(9) } : item);
  assert.deepEqual(ids(filterJds(edited, { limit: 2, cursor: first.nextCursor! }).items), ["j3", "j2"]);
  const deleted = all.filter((item) => item.id !== "j4");
  assert.deepEqual(ids(filterJds(deleted, { limit: 2, cursor: first.nextCursor! }).items), ["j3", "j2"]);
});

test("a malformed cursor still yields an empty page rather than restarting", () => {
  const all = [2, 1].map((day) => jd(`j${day}`, at(day)));
  const page = filterJds(all, { cursor: "not-a-cursor" });
  assert.deepEqual(page.items, []);
  assert.equal(page.nextCursor, null);
});

function experience(id: string, updatedAt: string): ExperienceDetail {
  return {
    id, category: "work", title: `title-${id}`, organization: null, role: null,
    location: null, startDate: null, endDate: null, tags: [], status: "active",
    currentRevisionId: null, createdAt: at(1), updatedAt, entityVersion: 1,
    deletedAt: null, revisions: [],
  };
}

function application(id: string, updatedAt: string): ApplicationRecord {
  return {
    id, jdId: "jd-1", resumeId: "resume-1", companyName: `Co-${id}`, roleName: "Engineer",
    jdTitleSnapshot: "JD", resumeTitleSnapshot: "Resume",
    resumeContentHashSnapshot: "a".repeat(64), deliveryMethod: "manual", targetUrl: null,
    appliedAt: at(1), status: "applied", pendingConfirmation: false, source: "manual",
    dedupeKey: null, companyBusiness: null, roleSummary: null, companyCulture: null,
    rejectionReason: null, entityVersion: 1, createdAt: at(1), updatedAt,
    deletedAt: null, syncStatus: "clean",
  };
}

function jd(id: string, updatedAt: string): JdRecord {
  return {
    id, title: `jd-${id}`, company: null, targetRole: null, sourceKind: "manual",
    sourceUrl: null, rawText: "raw", requirements: [], jdHash: "hash",
    requirementMapId: null, requirementsOrigin: "app_extracted", sourceThreadId: null,
    createdAt: at(1), updatedAt, entityVersion: 1, deletedAt: null,
  };
}
