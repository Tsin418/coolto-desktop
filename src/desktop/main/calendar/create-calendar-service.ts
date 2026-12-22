import { join } from "node:path";

import { app, shell } from "electron";

import { localScopeKey } from "../../../privacy/local-scope.js";
import type { ApplicationSyncStore } from "../application-library/application-sync-store.js";
import type { InterviewSyncStore } from "../tracker/interview-sync-store.js";
import type { ReminderSyncStore } from "../tracker/reminder-sync-store.js";
import { CalendarEventRelease } from "./calendar-event-release.js";
import { CalendarSyncService } from "./calendar-sync-service.js";
import { ElectronCalendarLinkStore } from "./electron-calendar-link-store.js";
import { InterviewCalendarFiles } from "./interview-calendar-files.js";
import { NativeEventKitAdapter } from "./native-eventkit-adapter.js";

/** The macOS calendar connection plus what works everywhere: calendar files. */
export interface DesktopCalendar {
  sync: CalendarSyncService;
  events: CalendarEventRelease;
  files: InterviewCalendarFiles;
  clearAll(): Promise<void>;
}

export function createCalendarService(
  apiBaseUrl: string,
  ownerId: string,
  applications: ApplicationSyncStore,
  interviews: InterviewSyncStore,
  reminders: ReminderSyncStore,
): DesktopCalendar {
  const adapter = new NativeEventKitAdapter();
  const links = new ElectronCalendarLinkStore(apiBaseUrl, ownerId);
  const events = new CalendarEventRelease(adapter, links, (id) => interviews.exists(id));
  const files = new InterviewCalendarFiles(
    join(app.getPath("userData"), "calendar-files", localScopeKey(apiBaseUrl, ownerId)),
    applications, interviews, reminders, (path) => shell.openPath(path),
  );
  void events.dropStaleLinks().catch(() => undefined);
  return {
    sync: new CalendarSyncService(adapter, links, applications, interviews, reminders),
    events, files,
    clearAll: async () => {
      // Both are tried: a locked calendar file must not keep the links on this computer.
      const results = await Promise.allSettled([links.clearAll(), files.clearAll()]);
      const failed = results.find((result) => result.status === "rejected");
      if (failed) throw failed.reason;
    },
  };
}
