import type { BrowserWindow } from "electron";

import type { ApplicationSyncStore } from "../application-library/application-sync-store.js";
import { createCalendarService } from "../calendar/create-calendar-service.js";
import type { LocalWorkspace } from "../local-workspace.js";
import { ApplicationTrackerDetailService } from "./application-tracker-detail-service.js";
import { InterviewProposalService } from "./interview-proposal-service.js";
import { InterviewSyncStore } from "./interview-sync-store.js";
import { NoteProposalService } from "./note-proposal-service.js";
import { NoteSyncStore } from "./note-sync-store.js";
import { ReminderNotificationScheduler } from "./reminder-notification-scheduler.js";
import { ReminderProposalService } from "./reminder-proposal-service.js";
import { ReminderSyncStore } from "./reminder-sync-store.js";
import { StatusEventReader } from "./status-event-reader.js";
import { TrackerRecoveryService } from "./tracker-recovery-service.js";

interface TrackerServicesInput {
  apiBaseUrl: string;
  ownerId: string;
  syncStore: ReturnType<LocalWorkspace["requireStore"]>;
  changed: () => void;
  applications: ApplicationSyncStore;
  window: BrowserWindow;
}

/** What hangs on an application: interviews, notes, reminders and what is made of them. */
export function createTrackerServices(
  { apiBaseUrl, ownerId, syncStore, changed, applications, window }: TrackerServicesInput,
) {
  const interviews = new InterviewSyncStore(syncStore, changed);
  const notes = new NoteSyncStore(syncStore, changed);
  const reminders = new ReminderSyncStore(syncStore, changed);
  return {
    interviews,
    interviewProposals: new InterviewProposalService(interviews),
    notes,
    noteProposals: new NoteProposalService(notes),
    reminders,
    reminderProposals: new ReminderProposalService(reminders),
    calendar: createCalendarService(apiBaseUrl, ownerId, applications, interviews, reminders),
    trackerDetail: new ApplicationTrackerDetailService(
      new StatusEventReader(syncStore), interviews, notes, reminders, syncStore,
    ),
    reminderScheduler: new ReminderNotificationScheduler(reminders, interviews, syncStore, window),
    trackerRecovery: new TrackerRecoveryService(syncStore, changed),
  };
}
