import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { createLoopReminderApprovalDraft } from "../src/agent-task/loop-reminder-approval.js";

const fieldValueModule = "../src/desktop/renderer/src/app/approval-field-value.ts";
const { approvalFieldValue } = await import(fieldValueModule);

// A reminder card asked the user to accept "2026-12-28T02:00:00.000Z".
test("a card shows a stored instant as the local time of this computer", () => {
  const remindAt = "2026-12-28T02:00:00.000Z";
  const card = createLoopReminderApprovalDraft({
    id: "p", applicationId: "a", next: { title: "完成在线测评", remindAt, interviewRoundId: null },
  } as never);
  const shown = approvalFieldValue(card.preview.summary.find(({ label }) => label === "时间")!) as string;
  assert.doesNotMatch(shown, /T\d|Z$/u);
  const at = new Date(remindAt);
  assert.ok(shown.includes(String(at.getHours()).padStart(2, "0") + ":00"), shown);
  assert.ok(shown.includes(String(at.getDate())), shown);
  for (const label of ["有效期至", "首次运行", "到期时间"]) {
    assert.equal(approvalFieldValue({ label, value: remindAt }), shown, label);
  }
});

test("dates and the user's own text stay as they are", () => {
  for (const value of ["2026-12", "2026-12-28", "不过期", "2026-12-28T02:00:00.000Z 前"]) {
    assert.equal(approvalFieldValue({ label: "问题", value }), value);
  }
});

test("a chat that waits for an answer shows the card, not the start screen above it", () => {
  const view = readFileSync("src/desktop/renderer/src/app/AppChatWorkspace.vue", "utf8");
  assert.match(view, /v-if="emptyStages\.stage\.value && current\.messages\.length === 0 && !running && !pendingApproval"/u);
});

// After a restart a task shows its card again; the notice above it still said the card had expired.
test("a waiting card replaces the notice of the run before it", () => {
  const view = readFileSync("src/desktop/renderer/src/app/AppChatWorkspace.vue", "utf8");
  const rule = view.slice(view.indexOf("const showRunTerminal"), view.indexOf("/** The last message got no answer"));
  assert.match(rule, /status === "ready_for_approval"\) return resumeWorkspace/u);
  assert.match(rule, /return !pendingApproval\.value;/u);
});
