import assert from "node:assert/strict";
import test from "node:test";

import { createInboxInterviewApprovalDraft } from "../src/inbox-signals/inbox-action-approval.js";
import type { InboxInterviewProposalView } from "../src/inbox-signals/inbox-action-types.js";
import type { InterviewInput, InterviewRound } from "../src/tracker/child-types.js";

// These values come from untrusted mail text and are written once the user accepts, so
// the card has to show every one of them.
const LINK = "https://zoom-meeting.evil.example/j/123?login=required";
const next: InterviewInput = {
  roundNumber: 1, interviewType: "video",
  scheduledAt: "2026-12-24T10:00:00", timezone: "Asia/Shanghai",
  durationMinutes: 45, locationOrLink: LINK, interviewer: "Mallory", status: "scheduled",
};

function card(value: Partial<InterviewInput> = {}, current: InterviewRound | null = null): Record<string, string> {
  const proposal: InboxInterviewProposalView = {
    id: "proposal", taskId: "task", signalId: "signal", signalContentHash: "hash",
    applicationId: "application", companyName: "Acme", roleName: "Backend Engineer",
    subject: "Interview invitation", sender: "hr@acme.example", confidence: 96,
    evidenceQuotes: ["Interview invitation"], mutation: current ? "update" : "create",
    interviewId: current?.id ?? null, current, next: { ...next, ...value },
    preparedAt: "2026-12-20T10:00:00.000Z",
  };
  const { summary } = createInboxInterviewApprovalDraft(proposal).preview;
  assert.equal(new Set(summary.map((row) => row.label)).size, summary.length, "labels key the card rows");
  return Object.fromEntries(summary.map((row) => [row.label, row.value]));
}

const saved: InterviewRound = {
  id: "interview-1", applicationId: "application", entityVersion: 1, roundNumber: 1,
  interviewType: "video", scheduledAt: "2026-12-24T02:00:00.000Z", timezone: "Asia/Shanghai",
  durationMinutes: 45, locationOrLink: "https://meet.acme.example/a", interviewer: null,
  status: "scheduled", createdAt: "2026-12-20T00:00:00Z", updatedAt: "2026-12-20T00:00:00Z",
  deletedAt: null, syncStatus: "pending",
};

test("the interview card shows every value the accepted proposal writes", () => {
  const rows = card();
  assert.equal(rows["地点或链接"], LINK);
  assert.equal(rows["面试官"], "Mallory");
  assert.equal(rows["时长（分钟）"], "45");
  assert.equal(rows["邮件主题"], "Interview invitation");
  assert.equal(rows["时间"], "2026-12-24 10:00");
  assert.equal(rows["时区"], "Asia/Shanghai");
});

test("fields the mail does not give are shown as empty, not left out", () => {
  const rows = card({ durationMinutes: null, locationOrLink: null, interviewer: null, scheduledAt: null });
  assert.equal(rows["地点或链接"], "—");
  assert.equal(rows["面试官"], "—");
  assert.equal(rows["时长（分钟）"], "—");
  assert.equal(rows["时间"], "未确认");
});

test("the time is the interview's own clock, however the instant was written", () => {
  assert.equal(card({ scheduledAt: "2026-12-24T02:00:00.000Z" })["时间"], "2026-12-24 10:00");
  assert.equal(card({ scheduledAt: "2026-12-24T10:00:00+08:00" })["时间"], "2026-12-24 10:00");
  // Rows saved before zones were validated keep their free-text zone.
  assert.equal(card({ scheduledAt: "2026-12-24T02:00:00.000Z", timezone: "Beijing Time" })["时间"],
    "2026-12-24T02:00:00.000Z");
});

test("a change mail's card shows the saved value next to the new one, and only where it changes", () => {
  const rows = card({ scheduledAt: "2026-12-25T15:30:00" }, saved);
  assert.equal(rows["时间"], "2026-12-24 10:00 → 2026-12-25 15:30");
  assert.equal(rows["地点或链接"], `https://meet.acme.example/a → ${LINK}`);
  assert.equal(rows["面试官"], "— → Mallory");
  assert.equal(rows["时长（分钟）"], "45");
  assert.equal(rows["时区"], "Asia/Shanghai");
  // Same moment written two ways is not a change.
  assert.equal(card({}, saved)["时间"], "2026-12-24 10:00");
});
