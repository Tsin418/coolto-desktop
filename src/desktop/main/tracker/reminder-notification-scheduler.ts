import { Notification, type BrowserWindow } from "electron";

import type { InterviewRound, Reminder } from "../../../tracker/child-types.js";
import { deadlineNoticeText } from "../../../tracker/deadline-notice-text.js";
import { deadlineNotice } from "../../../tracker/deadline-reminders.js";
import { interviewNoticeText } from "../../../tracker/interview-notice-text.js";
import { interviewNotice } from "../../../tracker/interview-reminders.js";
import { reminderNotificationText } from "../../../tracker/reminder-schedule.js";
import { hostLanguage, hostText } from "../host-language.js";
import type { LocalSyncStore } from "../sync/local-sync-store.js";
import type { InterviewSyncStore } from "./interview-sync-store.js";
import type { ReminderSyncStore } from "./reminder-sync-store.js";
import { ReminderSchedulerCore } from "./reminder-scheduler-core.js";
import { ScheduledReminders } from "./scheduled-reminders.js";

const SCAN_INTERVAL_MS = 15_000;

export class ReminderNotificationScheduler {
  readonly #core: ReminderSchedulerCore;
  readonly #timer: ReturnType<typeof setInterval>;
  #disposed = false;
  #scanChain: Promise<void> = Promise.resolve();
  public constructor(
    reminders: ReminderSyncStore,
    interviews: InterviewSyncStore,
    ledger: LocalSyncStore,
    window: BrowserWindow,
  ) {
    this.#core = new ReminderSchedulerCore(
      new ScheduledReminders(reminders, interviews, ledger),
      ledger,
      window,
      (reminder, missed, others) => {
        const text = noticeText(ledger, reminder, missed);
        const more = others
          ? `\n${hostText("另有 {count} 条提醒也已到期，可以在「今天」里查看").replace("{count}", String(others))}` : "";
        return new Notification({ title: hostText(text.title), body: text.body + more, silent: false });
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

function noticeText(
  ledger: LocalSyncStore, reminder: Reminder, missed: boolean,
): { title: string; body: string } {
  const application = ledger.getEntity("application", reminder.applicationId)?.payload;
  const deadline = deadlineNotice(reminder.id);
  if (deadline) {
    const task = deadline.kind === "due" ? ledger.getEntity("reminder", deadline.sourceId)?.payload : undefined;
    const due = task?.dueAt ?? (application?.offer as { replyBy?: string } | undefined)?.replyBy;
    if (typeof due === "string") {
      return deadlineNoticeText({
        notice: deadline, due, task: task as { title: string } | undefined, application,
        now: Date.now(), language: hostLanguage(),
      });
    }
  }
  const notice = interviewNotice(reminder.id);
  const interview = notice && ledger.getEntity("interview_round", notice.interviewId)?.payload;
  return notice && interview
    ? interviewNoticeText({
        kind: notice.kind, interview: interview as unknown as InterviewRound, application,
        now: Date.now(), language: hostLanguage(),
      })
    : reminderNotificationText(reminder, missed, application);
}
