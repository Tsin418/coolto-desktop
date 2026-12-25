import { ApplicationSyncStore } from "../../src/desktop/main/application-library/application-sync-store.js";
import { JdSyncStore } from "../../src/desktop/main/jd-library/jd-sync-store.js";
import { MailTrackerUpdateService } from "../../src/desktop/main/mail-connections/mail-tracker-update-service.js";
import { NoticeCheckService } from "../../src/desktop/main/mail-connections/notice-check-service.js";
import { noticeApplicationWriter } from "../../src/desktop/main/mail-connections/notice-application-writer.js";
import { NoticeUndo } from "../../src/desktop/main/mail-connections/notice-undo.js";
import { TrackerChatRecords } from "../../src/desktop/main/mail-connections/tracker-chat-records.js";
import { InterviewProposalService } from "../../src/desktop/main/tracker/interview-proposal-service.js";
import { InterviewSyncStore } from "../../src/desktop/main/tracker/interview-sync-store.js";
import { NoteProposalService } from "../../src/desktop/main/tracker/note-proposal-service.js";
import { NoteSyncStore } from "../../src/desktop/main/tracker/note-sync-store.js";
import { ReminderProposalService } from "../../src/desktop/main/tracker/reminder-proposal-service.js";
import { ReminderSyncStore } from "../../src/desktop/main/tracker/reminder-sync-store.js";
import { StatusEventReader } from "../../src/desktop/main/tracker/status-event-reader.js";
import { createMailUpdateApprovalDraft } from "../../src/inbox-signals/mail-update-approval.js";
import type { MailUpdateView } from "../../src/inbox-signals/mail-update-types.js";
import type { ApplicationStatus } from "../../src/tracker/types.js";
import { noop, openStore } from "./tracker-real-store.js";

export const ZONE = "Asia/Shanghai";
/** A Thursday, 10:00 in Shanghai. */
export const NOW = Date.parse("2026-12-24T02:00:00Z");

/** The tracker over the real local store, as one conversation with these messages sees it. */
export async function noticeTracker(texts: string[], options: { now?: number; lastReply?: string } = {}) {
  const store = await openStore();
  const jobs = new JdSyncStore(store, noop);
  const applications = new ApplicationSyncStore(store, noop);
  const interviews = new InterviewSyncStore(store, noop);
  const reminders = new ReminderSyncStore(store, noop);
  const notes = new NoteSyncStore(store, noop);
  const common = {
    applications, interviews, reminderProposals: new ReminderProposalService(reminders),
    userTexts: () => texts, deviceZone: ZONE, now: () => options.now ?? NOW,
  };
  const service = new MailTrackerUpdateService({
    ...common, interviewProposals: new InterviewProposalService(interviews),
    newApplications: noticeApplicationWriter({ jobs, applications }),
  });
  const records = new TrackerChatRecords({
    ...common, noteProposals: new NoteProposalService(notes), references: service.references,
    lastReply: () => options.lastReply,
  });
  return {
    store, jobs, applications, interviews, reminders, notes, service, records,
    /** An application that is saved already, with the status it has. */
    async apply(companyName: string, roleName = "后端开发工程师", status: ApplicationStatus = "applied") {
      const job = await jobs.createJd({ title: roleName, company: companyName, rawText: "岗位描述" });
      const saved = await applications.createApplication({
        jdId: job.id, companyName, roleName, deliveryMethod: "manual", appliedAt: "2026-12-10T02:00:00Z",
      });
      const steps: Record<ApplicationStatus, ApplicationStatus[]> = {
        applied: [], screening: ["screening"], interviewing: ["screening", "interviewing"],
        offer: ["screening", "interviewing", "offer"], rejected: ["rejected"], no_response: ["no_response"],
      };
      for (const toStatus of steps[status]) await applications.transitionApplication(saved.id, { toStatus });
      return saved;
    },
    interview: (applicationId: string, scheduledAt: string | null, roundNumber = 1) => interviews.create(applicationId, {
      roundNumber, interviewType: "video", scheduledAt, timezone: ZONE, durationMinutes: null,
      locationOrLink: null, interviewer: null, status: "scheduled",
    }),
  };
}

/** The same tracker behind the dialog for a pasted notice. */
export async function noticeDialog(texts: string[] = []) {
  const tracker = await noticeTracker(texts);
  const { interviews, reminders, jobs } = tracker;
  const statusEvents = (id: string) => new StatusEventReader(tracker.store).list(id);
  /** Jobs the user has written a message for. */
  const wroteFor = new Set<string>();
  const open = (applications: ApplicationSyncStore, now = () => NOW) => new NoticeCheckService({
    applications, interviews, deviceZone: ZONE, now,
    interviewProposals: new InterviewProposalService(interviews), reminderProposals: new ReminderProposalService(reminders),
    newApplications: noticeApplicationWriter({ jobs, applications }),
    statusEvents, undo: new NoticeUndo(tracker.store, noop, async (id) => wroteFor.has(id)),
  });
  return { ...tracker, notices: open(tracker.applications), open, statusEvents, wroteFor };
}

export function cardOf(view: MailUpdateView) {
  const { title, description, preview } = createMailUpdateApprovalDraft(view);
  return {
    title, description, notes: preview.warnings ?? [],
    rows: Object.fromEntries(preview.summary.map((field) => [field.label, field.value])),
  };
}
