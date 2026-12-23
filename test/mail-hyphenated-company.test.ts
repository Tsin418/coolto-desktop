import assert from "node:assert/strict";
import test from "node:test";

import type { ApplicationSyncStore } from "../src/desktop/main/application-library/application-sync-store.js";
import { MailTrackerUpdateService } from "../src/desktop/main/mail-connections/mail-tracker-update-service.js";
import { InterviewProposalService } from "../src/desktop/main/tracker/interview-proposal-service.js";
import type { InterviewSyncStore } from "../src/desktop/main/tracker/interview-sync-store.js";
import { ReminderProposalService } from "../src/desktop/main/tracker/reminder-proposal-service.js";
import type { ReminderSyncStore } from "../src/desktop/main/tracker/reminder-sync-store.js";
import { namesCompany } from "../src/inbox-signals/mail-company.js";
import { matchNotes } from "../src/inbox-signals/mail-update-notes.js";
import type { ApplicationRecord } from "../src/tracker/types.js";

function application(id: string, companyName: string): ApplicationRecord {
  return {
    id, jdId: "jd-1", resumeId: "resume-1", companyName, roleName: "Data Analyst",
    jdTitleSnapshot: null, resumeTitleSnapshot: null, resumeContentHashSnapshot: "a".repeat(64),
    deliveryMethod: "manual", targetUrl: null, appliedAt: null, status: "applied", pendingConfirmation: false,
    source: "manual", dedupeKey: null, companyBusiness: null, roleSummary: null, companyCulture: null,
    rejectionReason: null, entityVersion: 1, createdAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-01T00:00:00Z", deletedAt: null, syncStatus: "pending",
  };
}

const MAIL = "From: Dana <dana@northwind.example>\nSubject: Interview\n\nNorthwind Robotics would like to interview you.";

test("a company with a hyphen in its name is found in a mail that names it", () => {
  assert.equal(namesCompany(["Thank you for applying to Coca-Cola."], "Coca-Cola"), true);
  assert.equal(namesCompany(["Rolls-Royce invites you to an interview"], "Rolls-Royce plc"), true);
  assert.deepEqual(matchNotes(["T-Mobile would like to meet you"], application("a-1", "T-Mobile"), []), []);
});

test("one saved application at a hyphenated company does not break the search for every mail", async () => {
  const records = [application("a-1", "Northwind Robotics Inc."), application("a-2", "Hewlett-Packard")];
  const service = new MailTrackerUpdateService({
    applications: {
      listApplications: async () => ({ items: structuredClone(records), nextCursor: null }),
      getApplication: async (id: string) => structuredClone(records.find((item) => item.id === id)!),
    } as unknown as ApplicationSyncStore,
    interviews: { list: async () => [] } as unknown as InterviewSyncStore,
    interviewProposals: new InterviewProposalService({ list: async () => [] } as unknown as InterviewSyncStore),
    reminderProposals: new ReminderProposalService({ list: async () => [] } as unknown as ReminderSyncStore),
    userTexts: () => [MAIL], deviceZone: "America/New_York", now: () => Date.parse("2026-12-22T00:00:00Z"),
  });
  const found = await service.search({});
  assert.equal(found.items[0]!.companyName, "Northwind Robotics Inc.");
});
