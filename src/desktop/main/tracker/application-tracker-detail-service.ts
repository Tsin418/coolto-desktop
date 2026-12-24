import type { ApplicationTrackerDetail } from "../../../tracker/child-types.js";
import type { LocalSyncStore } from "../sync/local-sync-store.js";
import { InterviewSyncStore } from "./interview-sync-store.js";
import { NoteSyncStore } from "./note-sync-store.js";
import { ReminderSyncStore } from "./reminder-sync-store.js";
import { StatusEventReader } from "./status-event-reader.js";

export class ApplicationTrackerDetailService {
  public constructor(
    private readonly events: StatusEventReader,
    private readonly interviews: InterviewSyncStore,
    private readonly notes: NoteSyncStore,
    private readonly reminders: ReminderSyncStore,
    private readonly receipts: Pick<LocalSyncStore, "mutedInterviews" | "muteInterview">,
  ) {}

  public async get(applicationId: string): Promise<ApplicationTrackerDetail> {
    const id = applicationId.trim();
    if (!id) throw new Error("applicationId 不能为空");
    const [statusEvents, interviews, notes, reminders] = await Promise.all([
      this.events.list(id), this.interviews.list(id), this.notes.list(id), this.reminders.list(id),
    ]);
    return { statusEvents, interviews, notes, reminders };
  }

  public async overview(): Promise<ApplicationTrackerDetail> {
    const [statusEvents, interviews, notes, reminders] = await Promise.all([
      this.events.list(), this.interviews.list(), this.notes.list(), this.reminders.list(),
    ]);
    return { statusEvents, interviews, notes, reminders };
  }
  /** Interviews without the automatic reminders. */
  public mutedInterviews(): string[] { return this.receipts.mutedInterviews(); }

  public muteInterview(interviewId: string, muted: boolean): void {
    // An offer's or a task's deadline keeps its switch in the same place, under a key of its own.
    if (!/^(?:offer|due):./u.test(interviewId) && !this.interviews.exists(interviewId)) {
      throw new Error("这场面试已不存在");
    }
    this.receipts.muteInterview(interviewId, muted);
  }
}
