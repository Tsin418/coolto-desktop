import assert from "node:assert/strict";
import test from "node:test";

import { buildApplicationStrategySnapshot } from
  "../src/desktop/main/agent-task/ai-native-strategy-metrics.js";
import type { ApplicationRecord } from "../src/tracker/types.js";

// Weekly cadence must follow the user's own Monday, not the UTC one: a Monday
// 07:00 application in UTC+8 is still Sunday in UTC.
test("weekly cadence buckets applications by the user's local week", async () => {
  await inZone("Asia/Shanghai", () => {
    assert.deepEqual(cadence(["2026-03-09T07:00:00+08:00", "2026-03-08T23:30:00+08:00"]), [
      { weekStart: "2026-03-02", applications: 1 },
      { weekStart: "2026-03-09", applications: 1 },
    ]);
  });
  await inZone("America/New_York", () => {
    // Sunday 20:00 EDT is Monday 00:00Z, but still the user's previous week.
    assert.deepEqual(cadence(["2026-03-15T20:00:00-04:00", "2026-03-16T09:00:00-04:00"]), [
      { weekStart: "2026-03-09", applications: 1 },
      { weekStart: "2026-03-16", applications: 1 },
    ]);
  });
  await inZone("UTC", () => {
    assert.deepEqual(cadence(["2026-03-09T00:00:00Z", "2026-03-15T23:59:59Z"]), [
      { weekStart: "2026-03-09", applications: 2 },
    ]);
  });
});

function cadence(times: string[]) {
  return buildApplicationStrategySnapshot(times.map((time, index) => application(
    `app-${index}`, new Date(time).toISOString(),
  ))).cadenceByWeek;
}

function application(id: string, appliedAt: string): ApplicationRecord {
  return {
    id, jdId: null, resumeId: null, companyName: "Acme", roleName: "Engineer",
    jdTitleSnapshot: null, resumeTitleSnapshot: null, resumeContentHashSnapshot: null,
    deliveryMethod: "form_fill", targetUrl: null, appliedAt, status: "applied",
    pendingConfirmation: false, source: "manual", dedupeKey: id, companyBusiness: null,
    roleSummary: null, companyCulture: null, rejectionReason: null, entityVersion: 1,
    createdAt: appliedAt, updatedAt: appliedAt, deletedAt: null, syncStatus: "clean",
  } as ApplicationRecord;
}

async function inZone(zone: string, run: () => void): Promise<void> {
  const original = process.env.TZ;
  try {
    process.env.TZ = zone;
    run();
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
}
