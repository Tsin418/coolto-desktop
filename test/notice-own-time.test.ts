import assert from "node:assert/strict";
import test from "node:test";

import { NoticeCheckService } from "../src/desktop/main/mail-connections/notice-check-service.js";
import { noticeApplicationWriter } from "../src/desktop/main/mail-connections/notice-application-writer.js";
import { InterviewProposalService } from "../src/desktop/main/tracker/interview-proposal-service.js";
import { ReminderProposalService } from "../src/desktop/main/tracker/reminder-proposal-service.js";
import type { NoticeCheckView } from "../src/desktop/shared/types.js";
import { ownTime } from "../src/inbox-signals/mail-own-time.js";
import { writeReply } from "../src/reply/write-reply.js";
import { noticeTracker } from "./support/notice-tracker.js";
import { noop } from "./support/tracker-real-store.js";

const LONDON = "Europe/London";

async function london(now: string) {
  const tracker = await noticeTracker([]);
  const { applications, interviews, reminders, jobs } = tracker;
  const notices = new NoticeCheckService({
    applications, interviews, deviceZone: LONDON, now: () => Date.parse(now),
    interviewProposals: new InterviewProposalService(interviews), reminderProposals: new ReminderProposalService(reminders),
    newApplications: noticeApplicationWriter({ jobs, applications }),
  });
  return { ...tracker, notices };
}
const facts = (view: NoticeCheckView) => {
  assert.ok(view.recognized && view.update, "there is something to save");
  return Object.fromEntries(view.update.facts.map((item) => [item.label, item.value]));
};

test("a time of another zone is also shown on this computer's clock", async () => {
  const { notices, apply } = await london("2027-03-10T09:00:00Z");
  await apply("Contoso", "Designer");
  const view = await notices.check({ text: "Contoso: your interview is scheduled for 16 March 2027 at 10:00 PT." });
  assert.equal(facts(view)["时间"], "2027-03-16 10:00");
  assert.equal(facts(view)["你的时间"], "2027-03-16T17:00|Europe/London");
});

test("the same zone adds no line", async () => {
  const { notices, apply } = await london("2027-03-10T09:00:00Z");
  await apply("Contoso", "Designer");
  const view = await notices.check({ text: "Contoso: your interview is scheduled for 16 March 2027 at 10:00." });
  assert.equal(facts(view)["你的时间"], undefined);
});

test("14:00 CET at the end of March is one of two times, and the picked one is saved", async () => {
  const { notices, apply, interviews } = await london("2027-03-20T09:00:00Z");
  const saved = await apply("Contoso", "Designer");
  const text = "Contoso: your interview is scheduled for 31 March 2027 at 14:00 CET.";
  const open = await notices.check({ text });
  assert.ok(!open.recognized && open.choose, "it cannot be saved before the user says which");
  assert.equal(open.choose.kind, "zone");
  assert.deepEqual(open.choose.options.map((item) => item.at), ["2027-03-31T13:00", "2027-03-31T14:00"]);
  const view = await notices.check({ text, manual: { as: "interview", at: "2027-03-31T14:00" } });
  assert.ok(view.recognized && view.update);
  await notices.save(view.update.id);
  assert.equal((await interviews.list(saved.id))[0]!.scheduledAt, "2027-03-31T13:00:00.000Z");
});

test("a moved interview shows both times on this computer's clock", () => {
  assert.equal(ownTime({ scheduledAt: "2027-03-16T11:00", timezone: "America/Los_Angeles" },
    { scheduledAt: "2027-03-16T10:00", timezone: "America/Los_Angeles" }, LONDON),
  "2027-03-16T17:00 → 2027-03-16T18:00|Europe/London");
});

test("the confirmation of a picked time says which one is taken", () => {
  const facts_ = {
    company: "云帆科技", role: "测试工程师", name: "", phone: "", contact: "", slots: [], zone: "Asia/Shanghai", missing: [],
    interview: { round: 1, type: "other" as const, start: Date.parse("2026-12-30T08:00:00Z"), timeZone: "Asia/Shanghai" },
    picked: true,
  };
  assert.match(writeReply("confirm", "zh", "short", facts_).body, /我选12月30日（周三）16:00（北京时间）的面试/u);
  assert.match(writeReply("confirm", "en", "short", facts_).body, /I would like to take the interview on Wed, Dec 30 at 16:00/u);
});
