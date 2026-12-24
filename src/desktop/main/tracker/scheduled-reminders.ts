import type { Reminder } from "../../../tracker/child-types.js";
import { interviewNotice, interviewReminders, replacedReminders } from "../../../tracker/interview-reminders.js";
import type { ApplicationStatus } from "../../../tracker/types.js";
import type { LocalSyncStore } from "../sync/local-sync-store.js";
import { findReadable } from "../sync/readable-records.js";
import type { InterviewSyncStore } from "./interview-sync-store.js";
import type { ReminderSchedulerStore } from "./reminder-scheduler-core.js";
import type { ReminderSyncStore } from "./reminder-sync-store.js";

/** What the scheduler watches: the user's reminders and those that follow from the interviews. */
export class ScheduledReminders implements ReminderSchedulerStore {
  public constructor(
    private readonly reminders: Pick<ReminderSyncStore, "list" | "markDelivered">,
    private readonly interviews: Pick<InterviewSyncStore, "list">,
    private readonly store: Pick<LocalSyncStore, "getEntity" | "mutedInterviews" | "recordReminderDelivery">,
    private readonly now: () => number = Date.now,
  ) {}

  public async list(): Promise<Reminder[]> {
    const reminders = await this.reminders.list();
    // Interviews that cannot be read must not silence the reminders the user set.
    const interviews = await this.interviews.list().catch(() => []);
    return [...reminders, ...interviewReminders({
      interviews, reminders, now: this.now(), muted: new Set(this.store.mutedInterviews()),
      statusOf: (id) => findReadable(this.store, "application", id)?.payload.status as ApplicationStatus | undefined,
    })];
  }

  public async markDelivered(id: string, deliveredAt: string): Promise<void> {
    // A derived one has no record; the delivery receipt alone keeps it from coming back.
    if (interviewNotice(id)) return;
    const { interviewRoundId, remindAt } = await this.reminders.markDelivered(id, deliveredAt);
    if (!interviewRoundId) return;
    // Ticking this one off or putting it off must not bring back the automatic one it replaced.
    const interview = (await this.interviews.list()).find((item) => item.id === interviewRoundId);
    for (const item of interview ? replacedReminders(interview, remindAt) : []) {
      this.store.recordReminderDelivery(item.id, item.remindAt, deliveredAt);
    }
  }
}
