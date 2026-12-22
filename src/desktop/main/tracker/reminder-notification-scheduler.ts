import { Notification, type BrowserWindow } from "electron";

import { reminderNotificationText } from "../../../tracker/reminder-schedule.js";
import { hostText } from "../host-language.js";
import type { LocalSyncStore } from "../sync/local-sync-store.js";
import { ReminderSyncStore } from "./reminder-sync-store.js";
import { ReminderSchedulerCore } from "./reminder-scheduler-core.js";

const SCAN_INTERVAL_MS = 15_000;

export class ReminderNotificationScheduler {
  readonly #core: ReminderSchedulerCore;
  readonly #timer: ReturnType<typeof setInterval>;
  #disposed = false;
  #scanChain: Promise<void> = Promise.resolve();
  public constructor(
    reminders: ReminderSyncStore,
    ledger: LocalSyncStore,
    window: BrowserWindow,
  ) {
    this.#core = new ReminderSchedulerCore(
      reminders,
      ledger,
      window,
      (reminder, missed) => {
        const text = reminderNotificationText(
          reminder, missed, ledger.getEntity("application", reminder.applicationId)?.payload,
        );
        return new Notification({ ...text, title: hostText(text.title), silent: false });
      },
      () => new Date(),
      (reminder) => window.webContents.send("calendar:open-interview", {
        applicationId: reminder.applicationId, interviewId: reminder.interviewRoundId ?? "",
      }),
    );
    this.#timer = setInterval(() => void this.scan(), SCAN_INTERVAL_MS);
    this.#timer.unref();
    void this.scan();
  }


  public async scan(): Promise<void> {
    const next = this.#scanChain.then(async () => {
      if (this.#disposed || !Notification.isSupported()) return;
      await this.#core.scan();
    });
    this.#scanChain = next.then(() => undefined, () => undefined);
    await next;
  }

  public async quiesce(): Promise<void> {
    this.#disposed = true;
    clearInterval(this.#timer);
    this.#core.dispose();
    await this.#scanChain;
  }

  public dispose(): void {
    this.#disposed = true;
    clearInterval(this.#timer);
    this.#core.dispose();
  }
}
