import { comparable } from "../../../inbox-signals/mail-company.js";
import { checkMailTime } from "../../../inbox-signals/mail-time-check.js";
import { plainTimeText, readMailTimes } from "../../../inbox-signals/mail-times.js";
import { requireQuote } from "../../../inbox-signals/mail-update-evidence.js";
import type {
  ChatNoteInput, ChatNoteView, ChatReminderInput, ChatReminderView,
} from "../../../inbox-signals/tracker-chat-types.js";
import type { TrackerReferences } from "../../../inbox-signals/tracker-references.js";
import { reminderDayTime } from "../../../tracker/reminder-schedule.js";
import { resolveInstant, wallTimeOf } from "../../../tracker/zoned-instant.js";
import type { ApplicationSyncStore } from "../application-library/application-sync-store.js";
import type { InterviewSyncStore } from "../tracker/interview-sync-store.js";
import type { NoteProposalService } from "../tracker/note-proposal-service.js";
import type { ReminderProposalService } from "../tracker/reminder-proposal-service.js";

export interface TrackerChatRecordSource {
  applications: Pick<ApplicationSyncStore, "getApplication">;
  interviews: Pick<InterviewSyncStore, "list">;
  reminderProposals: ReminderProposalService;
  noteProposals: NoteProposalService;
  references: TrackerReferences;
  userTexts(): string[];
  /** The answer the user means by "save this"; undefined when there is none to save. */
  lastReply(): string | undefined;
  deviceZone: string;
  now?: () => number;
}

/** Reminders and notes the user asks for in a chat; each waits for its confirmation card. */
export class TrackerChatRecords {
  readonly #kinds = new Map<string, "reminder" | "note">();

  public constructor(private readonly source: TrackerChatRecordSource) {}

  public async prepareReminder(value: ChatReminderInput): Promise<ChatReminderView> {
    const { deviceZone, reminderProposals } = this.source;
    const about = await this.#about(value);
    const title = value.title.replace(/\s+/gu, " ").trim();
    const wall = reminderDayTime(value.remindAt.trim());
    const instant = resolveInstant(wall, deviceZone);
    const now = (this.source.now ?? Date.now)();
    if (!Number.isFinite(instant)) throw new Error("remindAt 无效：请写成 2026-12-28 或 2026-12-28T15:00");
    if (value.timeQuote) this.#checkTime(value.timeQuote, instant, wall.slice(0, 10), now);
    if (instant <= now) throw new Error("提醒时间已经过去，请核对日期");
    const saved = await reminderProposals.list(about.applicationId);
    if (saved.some((item) => item.status === "scheduled" && Date.parse(item.remindAt) === instant &&
      comparable(item.title) === comparable(title))) throw new Error("「投递与面试」里已经有这条提醒，不需要再添加");
    const remindAt = new Date(instant).toISOString();
    const proposal = await reminderProposals.prepareCreate(about.applicationId, {
      interviewRoundId: about.interviewId, title, remindAt, status: "scheduled", deliveredAt: null,
    });
    this.#kinds.set(proposal.id, "reminder");
    return { ...about.view, id: proposal.id, title, remindAt,
      remindText: `${wallTimeOf(remindAt, deviceZone).replace("T", " ")} (${deviceZone})` };
  }

  public async prepareNote(value: ChatNoteInput): Promise<ChatNoteView> {
    const about = await this.#about(value);
    const content = (value.useLastReply ? this.source.lastReply() : value.content)?.trim();
    if (!content) {
      throw new Error(value.useLastReply ? "前面没有可以保存的回答，请把要保存的内容写进 content"
        : "请把要保存的内容写进 content；要保存刚才的回答时用 useLastReply");
    }
    const proposal = await this.source.noteProposals.prepareCreate(about.applicationId, {
      interviewRoundId: about.interviewId, noteType: value.noteType, content,
    });
    this.#kinds.set(proposal.id, "note");
    return { ...about.view, id: proposal.id, noteType: value.noteType, content };
  }

  public async execute(id: string): Promise<"reminder" | "note"> {
    const kind = this.#kinds.get(id);
    if (!kind) throw new Error("确认内容已失效，请重新检查");
    await (kind === "note" ? this.source.noteProposals : this.source.reminderProposals).execute(id);
    return kind;
  }

  async #about(value: { applicationRef: string; interviewRef?: string }) {
    const { applications, interviews, references } = this.source;
    const application = await applications.getApplication(references.applicationId(value.applicationRef));
    const interviewId = value.interviewRef ? references.interviewId(value.interviewRef) : null;
    const round = interviewId ? (await interviews.list(application.id)).find((item) => item.id === interviewId) : undefined;
    if (interviewId && !round) throw new Error("这场面试不属于所选的投递，请重新查找");
    return { applicationId: application.id, interviewId, view: {
      applicationId: application.id, companyName: application.companyName, roleName: application.roleName,
      roundNumber: round?.roundNumber ?? null,
    } };
  }

  /** The Agent works out "下周五"; the host counts again. */
  #checkTime(quote: string, instant: number, day: string, now: number): void {
    const { deviceZone } = this.source;
    const texts = this.source.userTexts();
    const today = wallTimeOf(new Date(now).toISOString(), deviceZone).slice(0, 10);
    const clock = readMailTimes(plainTimeText(quote), today).some((time) => time.minutes);
    const { problem } = checkMailTime({
      source: requireQuote(texts, quote, "timeQuote "), quote, instant: clock ? instant : null, day,
      timezone: deviceZone, deviceZone, now, kind: "deadline",
    });
    if (problem) throw new Error(problem.replace("邮件写的是", "用户说的是").replace(/（邮件日期 [\d-]+）/u, ""));
  }
}
