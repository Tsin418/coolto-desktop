import assert from "node:assert/strict";
import test from "node:test";

import type { ApplicationSyncStore } from "../src/desktop/main/application-library/application-sync-store.js";
import { MailTrackerUpdateService, type MailUpdateInput } from "../src/desktop/main/mail-connections/mail-tracker-update-service.js";
import { InterviewProposalService } from "../src/desktop/main/tracker/interview-proposal-service.js";
import type { InterviewSyncStore } from "../src/desktop/main/tracker/interview-sync-store.js";
import { ReminderProposalService } from "../src/desktop/main/tracker/reminder-proposal-service.js";
import type { ReminderSyncStore } from "../src/desktop/main/tracker/reminder-sync-store.js";
import { checkMailTime } from "../src/inbox-signals/mail-time-check.js";
import type { ApplicationRecord } from "../src/tracker/types.js";
import { resolveInstant } from "../src/tracker/zoned-instant.js";

const NEW_YORK = "America/New_York";
/** An on-site interview in Connecticut, which keeps New York time. "CT" is the state in the address. */
const MAIL = [
  "From: Dana Reyes <dana@northwind.example>", "Subject: Interview at Northwind Robotics", `Date: 2026-12-22 10:00 (${NEW_YORK})`, "",
  "Hi Wei,", "", "Northwind Robotics would like to invite you to an on-site interview on December 29 at 2:00 PM.", "",
  "Address: 100 Main St, Stamford, CT 06901", "", "Dana",
].join("\n");

function service(): MailTrackerUpdateService {
  const record = {
    id: "a-1", jdId: "jd-1", resumeId: "resume-1", companyName: "Northwind Robotics", roleName: "Data Analyst",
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
    userTexts: () => [MAIL], deviceZone: NEW_YORK, now: () => Date.parse("2026-12-22T16:00:00Z"),
  });
}
const invited = (interview: NonNullable<MailUpdateInput["interview"]>): MailUpdateInput => ({
  applicationRef: "app_1", change: "interview_invited", evidenceQuotes: ["invite you to an on-site interview"],
  interview: { interviewType: "onsite", timeQuote: "December 29 at 2:00 PM", ...interview },
});

test("the state in a postal address is not the time zone of the mail: 2 PM here is accepted", async () => {
  const updates = service();
  await updates.search({});
  const view = await updates.prepare(invited({ startsAt: "2026-12-29T14:00" }));
  assert.deepEqual(view.notes, ["zone_not_stated"]);
});

test("an Agent that does what the host's refusal says does not save the interview an hour late, unwarned", async () => {
  const updates = service();
  await updates.search({});
  const view = await updates.prepare(invited({ startsAt: "2026-12-29T14:00" })).catch((error: unknown) => {
    // The refusal asks for "the timezone and timezoneQuote that fit" the zone it read: "CT".
    assert.match(String(error), /请填写对应的 timezone 和 timezoneQuote/u);
    return updates.prepare(invited({ startsAt: "2026-12-29T14:00", timezone: "America/Chicago", timezoneQuote: "CT" }));
  });
  const saved = new Date(resolveInstant(view.interview!.next.scheduledAt!, view.interview!.next.timezone)).toISOString();
  assert.deepEqual([saved, view.notes], ["2026-12-29T19:00:00.000Z", ["zone_not_stated"]],
    "2 PM in Stamford is 19:00 UTC; anything else needs a warning on the card");
});

test("a language certificate or a trainee programme is not a time zone either", () => {
  const check = (body: string, quote: string) => checkMailTime({
    source: `发件人：HR <hr@xinghe.example>\n主题：面试通知\n时间：2026-12-22 10:00 (Asia/Shanghai)\n\n${body}`, quote,
    instant: resolveInstant("2026-12-29T14:00", "Asia/Shanghai"), day: "2026-12-29", timezone: "Asia/Shanghai",
    deviceZone: "Asia/Shanghai", now: Date.parse("2026-12-22T04:00:00Z"), kind: "event",
  }).problem;
  assert.equal(check("面试时间：12月29日下午2点，地点：星河大厦。\n请携带身份证、学历证书和CET6证书原件。", "12月29日下午2点"), null);
  assert.equal(check("欢迎参加星河科技2027届MT项目面试。\n面试时间：12月29日下午2点。", "12月29日下午2点"), null);
});
