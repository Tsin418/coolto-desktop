import assert from "node:assert/strict";
import test from "node:test";

import { updateForRounds, type NoticeUpdate } from "../src/desktop/main/mail-connections/notice-round.js";
import { TrackerReferences } from "../src/inbox-signals/tracker-references.js";
import type { InterviewRound } from "../src/tracker/child-types.js";

test("a notice without a time zone is compared in the zone of the reader, whatever the process runs in", () => {
  const update = {
    change: "interview_invited", evidenceQuotes: ["面试时间：12月30日 14:00"],
    interview: { startsAt: "2026-12-30T14:00", roundNumber: 1 },
  } as unknown as NoticeUpdate;
  const about = { roundNumber: 1, days: [] };
  const saved = (scheduledAt: string) => [{ id: "a", roundNumber: 1, interviewType: "video", status: "scheduled", scheduledAt, timezone: "UTC" }] as unknown as InterviewRound[];
  const context = (rounds: InterviewRound[], deviceZone: string) =>
    ({ about, rounds, deviceZone, references: new TrackerReferences(), now: Date.parse("2026-12-24T02:00:00Z") });
  for (const [zone, at] of [["Asia/Shanghai", "2026-12-30T06:00:00.000Z"], ["America/New_York", "2026-12-30T19:00:00.000Z"]] as const) {
    assert.equal(updateForRounds(update, context(saved(at), zone)).update, update, zone);
    // Another time for the same round is for the user to settle.
    assert.equal(updateForRounds(update, context(saved("2026-12-30T10:00:00.000Z"), zone)).pick?.why, "same_round", zone);
  }
});
