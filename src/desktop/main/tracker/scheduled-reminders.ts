import type { Reminder } from "../../../tracker/child-types.js";
import { deadlineNotice, deadlineReminders, silenced } from "../../../tracker/deadline-reminders.js";
import type { DeadlineApplication } from "../../../tracker/deadlines.js";
import { interviewNotice, interviewReminders, replacedReminders } from "../../../tracker/interview-reminders.js";
import type { ApplicationStatus } from "../../../tracker/types.js";
import type { LocalSyncStore } from "../sync/local-sync-store.js";
import { findReadable, liveEntities } from "../sync/readable-records.js";
import type { InterviewSyncStore } from "./interview-sync-store.js";
import type { ReminderSchedulerStore } from "./reminder-scheduler-core.js";
import type { ReminderSyncStore } from "./reminder-sync-store.js";

/** What the scheduler watches: the user's reminders and those that follow from interviews and deadlines. */
export class ScheduledReminders implements ReminderSchedulerStore {
  public constructor(
    private readonly reminders: Pick<ReminderSyncStore, "list" | "markDelivered">,
    private readonly interviews: Pick<InterviewSyncStore, "list">,
    private readonly store: Pick<LocalSyncStore, "getEntity" | "listEntities" | "mutedInterviews" | "recordReminderDelivery">,
    private readonly now: () => number = Date.now,
  ) {}

  public async list(): Promise<Reminder[]> {
    const reminders = await this.reminders.list();
    // Interviews that cannot be read must not silence the reminders the user set.
    const interviews = await this.interviews.list().catch(() => []);
    const muted = new Set(this.store.mutedInterviews());
    const applications = liveEntities(this.store, "application")
      .map(({ entityId, payload }) => ({ ...payload, id: entityId }) as unknown as DeadlineApplication);
    const byId = new Map(applications.map((item) => [item.id, item]));
    const now = this.now();
    return [
      ...reminders.filter((item) => !silenced(item, byId.get(item.applicationId), muted)),
      ...interviewReminders({
        interviews, reminders, now, muted,
        statusOf: (id) => findReadable(this.store, "application", id)?.payload.status as ApplicationStatus | undefined,
      }),
      ...deadlineReminders({ applications, reminders, muted, now }),
    ];
  }

  public async markDelivered(id: string, deliveredAt: string, shownFor?: string): Promise<void> {
    // A derived one has no record; the delivery receipt alone keeps it from coming back.
    if (interviewNotice(id) || deadlineNotice(id)) return;
    const { interviewRoundId, remindAt, status } = await this.reminders.markDelivered(id, deliveredAt, shownFor);
    if (!interviewRoundId || status !== "delivered") return;
    // Ticking this one off or putting it off must not bring back the automatic one it replaced.
    const interview = (await this.interviews.list()).find((item) => item.id === interviewRoundId);
    for (const item of interview ? replacedReminders(interview, remindAt) : []) {
      this.store.recordReminderDelivery(item.id, item.remindAt, deliveredAt);
    }
  }
}
