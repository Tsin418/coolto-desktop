import assert from "node:assert/strict";
import test from "node:test";

import type { ApplicationSyncStore } from "../src/desktop/main/application-library/application-sync-store.js";
import { MailTrackerUpdateService, type MailUpdateInput } from "../src/desktop/main/mail-connections/mail-tracker-update-service.js";
import { InterviewProposalService } from "../src/desktop/main/tracker/interview-proposal-service.js";
import type { InterviewSyncStore } from "../src/desktop/main/tracker/interview-sync-store.js";
import { ReminderProposalService } from "../src/desktop/main/tracker/reminder-proposal-service.js";
import type { ReminderSyncStore } from "../src/desktop/main/tracker/reminder-sync-store.js";
import type { ApplicationRecord } from "../src/tracker/types.js";

/** Sent on Tuesday 22 December 2026, read the same day. */
const HEAD = "发件人：HR <hr@xinghe.example>\n主题：星河科技\n时间：2026-12-22 10:00\n\n";

function service(mail: string): MailTrackerUpdateService {
  const record = {
    id: "a-1", jdId: "jd-1", resumeId: "resume-1", companyName: "星河科技", roleName: "后端开发工程师",
    jdTitleSnapshot: null, resumeTitleSnapshot: null, resumeContentHashSnapshot: "a".repeat(64),
    deliveryMethod: "manual", targetUrl: null, appliedAt: null, status: "applied", pendingConfirmation: false,
    source: "manual", dedupeKey: null, companyBusiness: null, roleSummary: null, companyCulture: null,
    rejectionReason: null, entityVersion: 1, createdAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-01T00:00:00Z", deletedAt: null, syncStatus: "pending",
  } as ApplicationRecord;
  const interviews = { list: async () => [] } as unknown as InterviewSyncStore;
  return new MailTrackerUpdateService({
    applications: {
      listApplications: async () => ({ items: [structuredClone(record)], nextCursor: null }),
      getApplication: async () => structuredClone(record),
    } as unknown as ApplicationSyncStore,
    interviews, interviewProposals: new InterviewProposalService(interviews),
    reminderProposals: new ReminderProposalService({ list: async () => [] } as unknown as ReminderSyncStore),
    userTexts: () => [mail], deviceZone: "Asia/Shanghai", now: () => Date.parse("2026-12-22T04:00:00Z"),
  });
}

/** Sends the value; when the host refuses it and names another one, sends that one, as an Agent does. */
async function prepared(updates: MailTrackerUpdateService, input: (value?: string) => MailUpdateInput) {
  await updates.search({});
  return updates.prepare(input()).catch((error: unknown) => {
    const named = /应为 (\d{4}-\d{2}-\d{2})(?: (\d{2}:\d{2}))?/u.exec(String(error));
    if (!named) throw error;
    return updates.prepare(input(named[2] ? `${named[1]}T${named[2]}` : named[1]));
  });
}

test("“within 3 days” is not the 3rd of next month", async () => {
  const view = await prepared(service(`${HEAD}星河科技很高兴通知您通过了后端开发工程师的全部面试。请在3日内回复是否接受offer。`), (dueAt = "2026-12-25") => ({
    applicationRef: "app_1", change: "deadline_only", evidenceQuotes: ["请在3日内回复是否接受offer"],
    deadline: { title: "回复是否接受 offer", dueAt, timeQuote: "请在3日内回复" },
  }));
  assert.equal(view.deadline?.dueText, "2026-12-25");
});

test("a building number between the date and the clock is not the date of the interview", async () => {
  const quote = "12月29日到科技园5号楼前台，下午2点开始面试";
  const view = await prepared(service(`${HEAD}星河科技邀请您参加后端开发工程师面试，请于${quote}。`), (startsAt = "2026-12-29T14:00") => ({
    applicationRef: "app_1", change: "interview_invited", evidenceQuotes: ["邀请您参加后端开发工程师面试"],
    interview: { interviewType: "onsite", startsAt, timeQuote: quote },
  }));
  assert.equal(view.interview?.next.scheduledAt, "2026-12-29T14:00");
});
