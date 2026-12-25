import assert from "node:assert/strict";
import test from "node:test";

import { noticeText, readMailNotice } from "../src/inbox-signals/mailbox/mailbox-notice.js";

const clock = { now: Date.parse("2026-12-25T05:30:00Z"), deviceZone: "Asia/Shanghai", language: "zh" as const };
const mail = (subject: string, bodyText: string) => ({
  direction: "received" as const, sender: "hr@yunfan.example", subject, bodyText, receivedAt: "2026-12-25T02:00:00Z",
  sentDate: "Fri, 25 Dec 2026 02:00:00 +0000", internetMessageId: "<a@example>",
}) as never;

test("a found mail that asks to choose a time is kept, also under a plain subject", () => {
  for (const body of [
    "您好，应聘的岗位进入面试环节，请从以下时间中选择一个面试时间回复我们：12月28日 10:00、12月29日 14:00。",
    "Your application moved on. Please book your interview time through https://calendly.com/yunfan/interview.",
  ]) {
    const text = noticeText(mail("下一步安排", body), [], clock);
    assert.ok(text, body);
    const notice = readMailNotice(text, clock);
    assert.deepEqual([notice?.kind, notice?.choose, notice?.at], ["interview", true, null]);
  }
});
