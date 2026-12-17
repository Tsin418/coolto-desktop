import assert from "node:assert/strict";
import test from "node:test";

import {
  interviewWritePayload, toInterview, validateInterview,
} from "../src/desktop/main/tracker/interview-sync-mapping.js";
import type { InterviewInput } from "../src/tracker/child-types.js";

// The inbox tool sends the mail's wall time plus a separate IANA zone. The stored
// instant must follow that zone, never the computer's, so each case runs in several.
const ZONES = ["Asia/Shanghai", "America/New_York", "UTC"];

test("an offset-less interview time is read in the interview's own time zone", async () => {
  await inZones(() => {
    const cases: Array<[string, string, string]> = [
      ["2026-03-10T10:00:00", "America/New_York", "2026-03-10T14:00:00.000Z"], // EDT
      ["2026-01-15T10:00", "America/New_York", "2026-01-15T15:00:00.000Z"], // EST
      ["2026-07-01 09:30:00", "Asia/Shanghai", "2026-07-01T01:30:00.000Z"],
      ["2026-11-01T01:30:00", "America/New_York", "2026-11-01T05:30:00.000Z"], // earlier of two
      ["2026-03-08T02:30:00", "America/New_York", "2026-03-08T07:30:00.000Z"], // gap → 03:30 EDT
    ];
    for (const [scheduledAt, timezone, expected] of cases) {
      const payload = interviewWritePayload("app-1", input({ scheduledAt, timezone }));
      assert.equal(payload.scheduledAt, expected, `${scheduledAt} ${timezone}`);
    }
  });
});

test("an explicit Z or offset keeps its instant, as the interview editor sends", async () => {
  await inZones(() => {
    assert.equal(interviewWritePayload("app-1", input({
      scheduledAt: "2026-03-10T10:00:00+08:00", timezone: "America/New_York",
    })).scheduledAt, "2026-03-10T02:00:00.000Z");
    assert.equal(interviewWritePayload("app-1", input({
      scheduledAt: "2026-12-12T02:00:00.000Z", timezone: "Asia/Hong_Kong",
    })).scheduledAt, "2026-12-12T02:00:00.000Z");
    assert.equal(interviewWritePayload("app-1", input({ scheduledAt: null })).scheduledAt, null);
  });
});

test("a date without a time, or a time that does not exist, is refused", async () => {
  await inZones(() => {
    for (const scheduledAt of [
      "2026-03-10", "2026-02-30T10:00:00", "2026-03-10T24:00:00", "March 10, 2026 10:00",
      "2026-03-10T10:00:00+0800x",
    ]) {
      assert.throws(() => validateInterview(input({ scheduledAt })), /面试时间/u, scheduledAt);
    }
  });
});

test("a timezone calendar sync would refuse is refused at write time", () => {
  for (const timezone of ["Beijing Time", "GMT+8", "Mars/Olympus", " "]) {
    assert.throws(() => interviewWritePayload("app-1", input({ timezone })), /面试时区/u, timezone);
  }
  assert.equal(validateInterview(input({ timezone: " Asia/Shanghai " })).timezone, "Asia/Shanghai");
});

test("rows stored before this check stay readable", () => {
  const round = toInterview({
    entityType: "interview_round", entityId: "i", entityVersion: 1, localVersion: 1,
    syncStatus: "clean", operation: "upsert", changedAt: "2026-03-01T00:00:00.000Z",
    payload: { id: "i", applicationId: "a", roundNumber: 1, interviewType: "video",
      scheduledAt: "2026-03-10T10:00:00", timezone: "Beijing Time", durationMinutes: 60,
      locationOrLink: null, interviewer: null, status: "scheduled",
      createdAt: "2026-03-01T00:00:00.000Z", updatedAt: "2026-03-01T00:00:00.000Z" },
  });
  assert.equal(round.scheduledAt, "2026-03-10T10:00:00");
  assert.equal(round.timezone, "Beijing Time");
});

function input(patch: Partial<InterviewInput>): InterviewInput {
  return {
    roundNumber: 1, interviewType: "video", scheduledAt: "2026-03-10T10:00:00.000Z",
    timezone: "America/New_York", durationMinutes: 60, locationOrLink: null,
    interviewer: null, status: "scheduled", ...patch,
  };
}

test("a row saved before IANA validation stays editable while its zone is unchanged", () => {
  // Only the inbox tool could store such a zone; the editor has no zone field and
  // sends the stored one back, so an unchanged legacy zone must not block the edit.
  const legacy = input({ scheduledAt: "2026-03-10T02:00:00.000Z", timezone: "Beijing Time" });
  assert.equal(validateInterview(legacy, "Beijing Time").timezone, "Beijing Time");
  assert.equal(
    interviewWritePayload("app-1", legacy, " Beijing Time ").scheduledAt,
    "2026-03-10T02:00:00.000Z",
  );
  assert.throws(() => validateInterview(input({ timezone: "GMT+8" }), "Beijing Time"), /面试时区/u);
  assert.throws(() => validateInterview(legacy), /面试时区/u);
});

async function inZones(run: (zone: string) => void): Promise<void> {
  const original = process.env.TZ;
  try {
    for (const zone of ZONES) {
      process.env.TZ = zone;
      run(zone);
    }
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
}

test("a bare UTC offset is refused as an interview zone, as the macOS calendar cannot use it", () => {
  for (const timezone of ["+08:00", "-0500", "+08", "UTC+8"]) {
    assert.throws(() => validateInterview(input({ timezone })), /面试时区/u, timezone);
  }
  assert.equal(validateInterview(input({ timezone: "Etc/GMT-8" })).timezone, "Etc/GMT-8");
  assert.equal(validateInterview(input({ timezone: "UTC" })).timezone, "UTC");
  assert.equal(validateInterview(input({ timezone: "+08:00" }), "+08:00").timezone, "+08:00");
});
