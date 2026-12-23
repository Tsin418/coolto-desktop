import assert from "node:assert/strict";
import test from "node:test";

import type { ApplicationSyncStore } from "../src/desktop/main/application-library/application-sync-store.js";
import { MailTrackerUpdateService, type MailUpdateInput } from "../src/desktop/main/mail-connections/mail-tracker-update-service.js";
import { InterviewProposalService } from "../src/desktop/main/tracker/interview-proposal-service.js";
import type { InterviewSyncStore } from "../src/desktop/main/tracker/interview-sync-store.js";
import { ReminderProposalService } from "../src/desktop/main/tracker/reminder-proposal-service.js";
import type { ReminderSyncStore } from "../src/desktop/main/tracker/reminder-sync-store.js";
import type { ApplicationRecord } from "../src/tracker/types.js";

function service(mail: string, now: string): MailTrackerUpdateService {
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
    userTexts: () => [mail], deviceZone: "Asia/Shanghai", now: () => Date.parse(now),
  });
}

/** Sends the value; when the host refuses it and names another one, sends that one, as an Agent does. */
async function deadline(mail: string, now: string, timeQuote: string, first: string) {
  const updates = service(mail, now);
  await updates.search({});
  const input = (dueAt: string): MailUpdateInput => ({
    applicationRef: "app_1", change: "deadline_only", evidenceQuotes: ["在线测评"],
    deadline: { title: "完成在线测评", dueAt, timeQuote },
  });
  return updates.prepare(input(first)).catch((error: unknown) => {
    const named = /应为 (\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})/u.exec(String(error));
    if (!named) throw error;
    return updates.prepare(input(`${named[1]}T${named[2]}`));
  });
}

test("24:00 on a day is the end of that day, not its beginning", async () => {
  const head = "发件人：HR <hr@xinghe.example>\n主题：星河科技\n时间：2026-12-22 10:00\n\n";
  for (const words of ["12月29日24:00前", "12月29日晚上12点前"]) {
    const view = await deadline(`${head}星河科技后端开发工程师在线测评已开放，请于${words}完成。`, "2026-12-22T04:00:00Z", words, "2026-12-30T00:00");
    assert.equal(view.deadline?.dueAt, "2026-12-29T16:00:00.000Z", `${words}: midnight after 29 December in Shanghai`);
  }
});

test("a test due “tonight at 24:00” still gets its reminder", async () => {
  // Sent and read at 10:00 on 29 December: fourteen hours are left.
  const mail = "发件人：HR <hr@xinghe.example>\n主题：星河科技\n时间：2026-12-29 10:00\n\n星河科技后端开发工程师在线测评将于今晚24:00关闭，请于今晚24:00前完成。";
  const view = await deadline(mail, "2026-12-29T02:00:00Z", "今晚24:00前", "2026-12-30T00:00");
  assert.equal(view.deadline?.dueAt, "2026-12-29T16:00:00.000Z");
});
