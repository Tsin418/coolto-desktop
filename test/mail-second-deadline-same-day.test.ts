import assert from "node:assert/strict";
import test from "node:test";

import type { ApplicationSyncStore } from "../src/desktop/main/application-library/application-sync-store.js";
import { MailTrackerUpdateService } from "../src/desktop/main/mail-connections/mail-tracker-update-service.js";
import { InterviewProposalService } from "../src/desktop/main/tracker/interview-proposal-service.js";
import type { InterviewSyncStore } from "../src/desktop/main/tracker/interview-sync-store.js";
import { ReminderProposalService } from "../src/desktop/main/tracker/reminder-proposal-service.js";
import type { ReminderSyncStore } from "../src/desktop/main/tracker/reminder-sync-store.js";
import type { ReminderInput } from "../src/tracker/child-types.js";
import type { ApplicationRecord } from "../src/tracker/types.js";

const HEAD = "发件人：HR <hr@xinghe.example>\n主题：星河科技\n时间：2026-12-22 10:00\n\n";

test("a second thing due on the same day is not taken for the reminder that is already there", async () => {
  const record = {
    id: "a-1", jdId: "jd-1", resumeId: "resume-1", companyName: "星河科技", roleName: "后端开发工程师",
    jdTitleSnapshot: null, resumeTitleSnapshot: null, resumeContentHashSnapshot: "a".repeat(64),
    deliveryMethod: "manual", targetUrl: null, appliedAt: null, status: "applied", pendingConfirmation: false,
    source: "manual", dedupeKey: null, companyBusiness: null, roleSummary: null, companyCulture: null,
    rejectionReason: null, entityVersion: 1, createdAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-01T00:00:00Z", deletedAt: null, syncStatus: "pending",
  } as ApplicationRecord;
  const texts = [`${HEAD}星河科技后端开发工程师：请在12月25日前提交成绩单。`];
  const reminders: ReminderInput[] = [];
  const interviews = { list: async () => [] } as unknown as InterviewSyncStore;
  const updates = new MailTrackerUpdateService({
    applications: {
      listApplications: async () => ({ items: [structuredClone(record)], nextCursor: null }),
      getApplication: async () => structuredClone(record),
    } as unknown as ApplicationSyncStore,
    interviews, interviewProposals: new InterviewProposalService(interviews),
    reminderProposals: new ReminderProposalService({
      list: async () => structuredClone(reminders),
      create: async (_applicationId: string, input: ReminderInput) => { reminders.push(input); return input; },
    } as unknown as ReminderSyncStore),
    userTexts: () => texts, deviceZone: "Asia/Shanghai", now: () => Date.parse("2026-12-22T04:00:00Z"),
  });
  await updates.search({});
  const first = await updates.prepare({ applicationRef: "app_1", change: "deadline_only", evidenceQuotes: ["提交成绩单"],
    deadline: { title: "提交成绩单", dueAt: "2026-12-25", timeQuote: "在12月25日前提交成绩单" } });
  await updates.execute(first.id);
  assert.deepEqual(reminders.map((item) => item.title), ["提交成绩单 · 2026-12-25"]);

  // The next mail of the same company: another task, due on the same day.
  texts.push(`${HEAD}星河科技后端开发工程师在线笔试已开放，请于12月25日18:00前完成。`);
  const second = await updates.prepare({ applicationRef: "app_1", change: "deadline_only", evidenceQuotes: ["在线笔试已开放"],
    deadline: { title: "完成在线笔试", dueAt: "2026-12-25T18:00", timeQuote: "请于12月25日18:00前完成" } });
  assert.equal(second.deadline?.title, "完成在线笔试");
});
