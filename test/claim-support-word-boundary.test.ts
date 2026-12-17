import assert from "node:assert/strict";
import test from "node:test";

import { findUnsupportedClaims } from "../src/resume/quality/claim-support.js";
import { RESUME_SOURCE_SNAPSHOT_SCHEMA_VERSION } from "../src/resume/source-types.js";
import { STANDARD_RESUME_TEMPLATE_SNAPSHOT } from "../src/resume/template-contract.js";
import type {
  BulletEvidenceBinding,
  ResumeSourceExperienceSnapshot,
  ResumeSourceSnapshot,
} from "../src/resume/source-types.js";

function experience(
  id: string,
  content: string,
  tags: string[],
): ResumeSourceExperienceSnapshot {
  return {
    id,
    category: "work",
    title: id,
    organization: null,
    role: null,
    location: null,
    startDate: null,
    endDate: null,
    tags,
    resumeSectionKey: "work",
    resumeSectionLabel: "工作经历",
    revisionId: `rev-${id}`,
    serverRevisionHash: null,
    contentHash: `hash-${id}`,
    content,
    updatedAt: "2026-07-02T00:00:00Z",
  };
}

function snapshot(experiences: ResumeSourceExperienceSnapshot[]): ResumeSourceSnapshot {
  return {
    schemaVersion: RESUME_SOURCE_SNAPSHOT_SCHEMA_VERSION,
    capturedAt: "2026-08-01T00:00:00Z",
    sourceFingerprint: "fixture-fingerprint",
    template: STANDARD_RESUME_TEMPLATE_SNAPSHOT,
    experiences,
    jd: null,
    profile: {} as never,
  };
}

function binding(sourceExperienceId: string, bulletText: string): BulletEvidenceBinding {
  return {
    bulletId: "b1",
    sourceExperienceId,
    bulletText,
    excerpts: [],
    matchedRequirementIds: [],
  };
}

function codes(
  experiences: ResumeSourceExperienceSnapshot[],
  sourceExperienceId: string,
  bulletText: string,
): string[] {
  return findUnsupportedClaims(snapshot(experiences), [
    binding(sourceExperienceId, bulletText),
  ]).map((issue) => issue.code);
}

test("'Co-led' in the source does not support upgrading to 'Led'", () => {
  const source = [experience("a", "Co-led the payments migration with the platform lead.", [])];
  assert.deepEqual(
    codes(source, "a", "Led the payments migration across three services"),
    ["unsupported_responsibility_claim"],
  );
  assert.deepEqual(
    codes(source, "a", "Co-led the payments migration across three services"),
    [],
  );
  assert.deepEqual(
    codes([experience("a", "Co-owned the on-call rotation.", [])], "a", "Owned the on-call rotation"),
    ["unsupported_responsibility_claim"],
  );
});

test("a plain 'led' in the source still supports 'Led'", () => {
  assert.deepEqual(
    codes([experience("a", "I led the payments migration.", [])], "a", "Led the payments migration"),
    [],
  );
});

test("Latin technology tags are not matched inside other words", () => {
  const others = [
    experience("b", "Built Excel models.", ["Excel"]),
    experience("c", "Wrote Rust services.", ["Rust"]),
  ];
  assert.deepEqual(
    codes(
      [experience("a", "Delivered the onboarding redesign.", []), ...others],
      "a",
      "Delivered the onboarding redesign with excellent user trust",
    ),
    [],
  );
});

test("Latin technology tags outside the source experience are still flagged", () => {
  const others = [experience("b", "Built Excel models.", ["Excel"])];
  assert.deepEqual(
    codes(
      [experience("a", "Delivered the onboarding redesign.", []), ...others],
      "a",
      "Delivered the onboarding redesign with Excel-based tracking",
    ),
    ["unsupported_technology_claim"],
  );
});

test("separator-insensitive tag spellings still verify", () => {
  const source = [
    experience("a", "Built Power BI dashboards for finance.", []),
    experience("b", "Reporting.", ["PowerBI"]),
  ];
  assert.deepEqual(codes(source, "a", "Built PowerBI dashboards for finance"), []);
});
