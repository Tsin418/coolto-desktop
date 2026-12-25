import { readOfferTerms } from "../../../inbox-signals/notice-offer.js";
import { mailUpdatePreview } from "../../../inbox-signals/mail-update-approval.js";
import type { MailUpdateInput } from "../../../inbox-signals/mail-update-types.js";
import { readNotice, type NoticeReading } from "../../../inbox-signals/notice-reading.js";
import { readAskedMove } from "../../../inbox-signals/notice-asked-move.js";
import { readRebooking } from "../../../inbox-signals/notice-rebooked.js";
import { readSlotOffer } from "../../../inbox-signals/notice-slots.js";
import { chatText } from "../../../inbox-signals/notice-chat-heads.js";
import { savedApplications } from "../../../inbox-signals/saved-applications.js";
import type { TrackerReferences } from "../../../inbox-signals/tracker-references.js";
import { localDay } from "../../../tracker/deadlines.js";
import { wallTimeOf } from "../../../tracker/zoned-instant.js";
import type { ApplicationStatusEvent, InterviewRound } from "../../../tracker/child-types.js";
import { emptyOffer, type ApplicationOffer } from "../../../tracker/offer.js";
import type {
  NoticeCheckRequest, NoticeCheckView, NoticeSaveResult, NoticeTarget, NoticeUndoResult,
} from "../../shared/types/notices.js";
import type { JdReader, JdWriter } from "../../../api/types.js";
import type { ApplicationSyncStore } from "../application-library/application-sync-store.js";
import { hostLanguage } from "../host-language.js";
import type { ApplicationTrackerDetailService } from "../tracker/application-tracker-detail-service.js";
import { calledOffUpdate, callOffChoice, KEEP, type CallOff } from "./notice-call-off.js";
import { askedUpdate, askedView } from "./notice-asked-view.js";
import { noticeApplicationWriter } from "./notice-application-writer.js";
import { alreadyRecorded } from "./notice-known.js";
import { offerFields } from "./notice-offer-fields.js";
import { manualKinds, typedUpdate } from "./notice-manual.js";
import { choices, namedIn } from "./notice-named.js";
import type { NoticeUndo } from "./notice-undo.js";
import { chooseView, PICKED, pickedUpdate, slotKinds } from "./notice-slot-view.js";
import { MailTrackerUpdateService, type MailTrackerUpdateSource } from "./mail-tracker-update-service.js";
import { asNewInterview, updateForRounds, type RoundContext, type RoundPlan } from "./notice-round.js";
import { roundChoices } from "./notice-round-choices.js";

/** Refusals the user can judge. Any other says that the notice may be read in another way. */
const FOR_THE_USER = /^(?:「投递与面试」里|这条投递已结束|这条投递已经拿到 Offer|这个截止时间)/u;
const NO_WAY_BACK = /^投递状态不能从/u;
const COMPUTED = "新时间是按记录里原来的时间推算的，请对照原文核对";
const CHANGED_LATELY = "这场面试刚改过。如果就是按这条通知改的，请不要再保存一次";
const CONVERTED = "原文写的是和格林尼治时间的时差，已换算成你电脑的时间，请核对";
const STILL_THERE = "原来那场面试还在记录里。约好新时间后，把旧的那场改成取消";
const COUNTED = {
  received: "截止时间是按收到消息的时间往后推算的，请对照原文核对",
  now: "不知道消息是什么时候收到的，截止时间从现在起算，请对照原文核对",
};
const SENT_DAY = "“明天”这类日期按消息上写的发送日期推算，请核对";

/**
 * Reads a pasted notice on this computer and saves it once the user has checked it in the dialog. No
 * model is asked; what is not certain is left for the Agent.
 */
export class NoticeCheckService {
  /** Belongs to the last check: an older result on the screen can no longer be saved. */
  #latest: MailTrackerUpdateService | undefined;
  #checks = 0;

  public constructor(private readonly source: Omit<MailTrackerUpdateSource, "userTexts"> & {
    statusEvents?(applicationId: string): Promise<ApplicationStatusEvent[]>;
    undo?: NoticeUndo;
  }) {}

  /** `receivedAt`: the text is a mail found in a mailbox, which may be one that was checked before. */
  public async check({ text, target: chosen, round, cancel, manual }: NoticeCheckRequest, receivedAt?: string): Promise<NoticeCheckView> {
    this.#latest = undefined;
    const run = ++this.#checks;
    const now = (this.source.now ?? Date.now)();
    const language = hostLanguage() === "en-US" ? "en" : "zh";
    const input = { now, deviceZone: this.source.deviceZone, language, receivedAt, pasted: !receivedAt } as const;
    const first = readNotice(text, input);
    // "原面试取消，请另选时间": what takes its place is read on its own.
    const unread = !first.update && !first.partial?.kind;
    const found = first.update?.change === "interview_canceled" || unread || !first.update && first.partial?.kind === "canceled"
      ? readRebooking(text, input) : null;
    // Where nothing was read at first, the cancellation itself has to name the interview.
    const rebooked = found && (!unread || /面试|面谈|\binterview/iu.test(found.quote)) ? found : null;
    // "能不能提前到上午11点？" moves nothing until the user agrees.
    const asked = !first.update && !rebooked ? readAskedMove(text, input) : null;
    const reading = rebooked ? { ...rebooked.reading, names: first.names } : first;
    // "哪个时间方便": the times, or the page to book on, are for the user to choose from.
    const offered = rebooked ? rebooked.offered : reading.update || asked ? null : readSlotOffer(text, input);
    // Without a time of its own the notice still says enough for one the user types.
    if (!reading.update && !reading.partial && !asked) return { recognized: false, doubt: reading.doubt ?? "kind" };
    // What the tracker is given leaves out who sent a chat message and when.
    const wall = wallTimeOf(new Date(now).toISOString(), this.source.deviceZone);
    const chat = chatText(text, wall);
    const sentOn = chat.sentOn === "unclear" || chat.sentOn === wall.slice(0, 10) ? undefined : chat.sentOn;
    const saved = (await savedApplications(this.source.applications)).filter((item) => !item.deletedAt);
    const { company, only } = namedIn(text, saved, reading.names);
    const names = { companyName: reading.names.companyName ?? "", roleName: reading.names.roleName ?? "" };
    const kinds = reading.update ? [] : asked ? [reading.partial?.subject === "test" ? "test" as const : "interview" as const]
      : offered ? slotKinds(offered, reading) : manualKinds(reading, company.length > 0);
    if (!reading.update && kinds.length === 0) return { recognized: false, doubt: reading.doubt ?? "kind" };
    // "您的面试改到周五" names no company; most likely it is one of the saved ones.
    const unknown = company.length === 0 && (names.companyName || saved.length === 0);
    const target = chosen ?? (only ? { applicationId: only.id } : unknown ? names : null);
    // A page to book on is kept as a task, without anything to type.
    const given = manual ?? (kinds[0] === "booking" ? { as: "booking" as const, at: "" } : undefined);
    const typed = !reading.update && given && kinds.includes(given.as) && (given.at || given.as === "booking")
      ? given : undefined;
    const form = reading.update ? {} : {
      // "明天下午方便来面试吗" is plainly about an interview; only its time is not settled.
      manual: { doubt: (reading.partial?.subject || offered || asked) && reading.doubt === "kind" ? "open" as const : reading.doubt ?? "kind" as const, kinds, as: typed?.as ?? manual?.as ?? kinds[0]! },
    };
    const where = { ...this.source, applications: saved, now, applicationId: target && "applicationId" in target ? target.applicationId : undefined };
    const picked = asked ? await askedView(asked, { ...where, test: kinds[0] === "test" }) : offered ? await chooseView(offered, where) : undefined;
    const update = typed ? pickedUpdate(asked ? askedUpdate(asked, typed.at) : typedUpdate(reading.partial!, typed, language, offered), picked, typed.at)
      : reading.update;
    const off = rebooked && target && "applicationId" in target
      ? callOffChoice(rebooked.old, await this.source.interviews.list(target.applicationId), { ...input, chosen: cancel }) : null;
    const extra = { ...picked ? { choose: picked } : {}, ...off ? { callOff: off.view } : {} };
    const base = { applications: choices(saved, company), names, target, ...form, ...extra };
    const open = { recognized: true as const, ...base };
    // Nothing to show yet: the user has not typed the time.
    if (!update) {
      return { recognized: false, doubt: reading.doubt ?? "kind", manual: { ...base, ...form.manual! }, ...extra };
    }
    if (!target || !("applicationId" in target) && !(target.companyName.trim() && target.roleName.trim())) {
      return { ...open, update: null, problem: null };
    }
    const application = target && "applicationId" in target ? saved.find((item) => item.id === target.applicationId) : undefined;
    if (receivedAt && !typed && !off?.round && application && await alreadyRecorded({
      application, receivedAt, reading, text, now: (this.source.now ?? Date.now)(), deviceZone: this.source.deviceZone,
      reminders: (id) => this.source.reminderProposals.list(id), interviews: (id) => this.source.interviews.list(id),
      events: async (id) => await this.source.statusEvents?.(id) ?? [],
    })) return { ...open, update: null, problem: null, known: true };
    const { undo } = this.source;
    const service = new MailTrackerUpdateService({
      ...this.source, userTexts: () => [chat.text], pasted: true, ...typed ? { typed: true } : {}, ...sentOn ? { sentOn } : {}, ...undo ? { observe: (id) => undo.observe(id) } : {},
    });
    try {
      const about = asked ? { days: [], move: { from: asked.from }, ...kinds[0] === "test" ? { test: true } : {} } : reading.about;
      const read = { ...reading, about, update };
      const { input, plan } = await this.#inputFor(read, target, service.references, round, receivedAt, off);
      const pick = plan.pick ? { pick: roundChoices(plan.pick, read, this.source.deviceZone, application?.companyName ?? "", receivedAt) } : {};
      // The user may have to choose another application, so the list stays.
      if (!input) return { ...open, ...pick, update: null, problem: plan.problem ?? null };
      const terms = update.change === "offer"
        ? readOfferTerms(chat.text, localDay(now)) : undefined;
      const view = await service.prepare(input, true, Boolean(terms && Object.keys(terms).length));
      // The answer to an earlier text can come last; what the user sees stays the one to save.
      if (run === this.#checks) this.#latest = service;
      const { summary, warnings } = mailUpdatePreview(view);
      // The dialog shows the application and the whole text itself.
      const facts = summary.slice(1, -1).filter(({ value }) =>
        value !== view.interview?.timeQuote && value !== "scheduled");
      const stored = saved.find((item) => item.id === view.applicationId)?.offer;
      // The user unticked the old interview, or the notice could not be taken apart.
      const kept = view.booking && (off ? off.view.value === KEEP : reading.partial?.kind === "canceled") && application
        && (await this.source.interviews.list(application.id)).some((item) => item.status === "scheduled" && Date.parse(item.scheduledAt ?? "") > now);
      const added = [...kept ? [STILL_THERE] : [],
        ...plan.computed ? [COMPUTED] : [], ...plan.changedLately ? [CHANGED_LATELY] : [],
        ...reading.about.estimated && view.deadline ? [COUNTED[reading.about.estimated]] : [], ...sentOn && !typed ? [SENT_DAY] : [],
        ...picked && view.interview ? [PICKED] : [], ...reading.about.converted && view.interview ? [CONVERTED] : [],
        ...offered?.estimated && view.booking ? [COUNTED[receivedAt ? "received" : "now"]] : [],
      ];
      return {
        ...open, ...pick, problem: null,
        update: { id: view.id, facts, warnings: [...warnings ?? [], ...added] },
        ...terms ? { offer: offerFields(stored ?? emptyOffer(), terms, view.deadline?.dueAt) } : {},
      };
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : "";
      if (NO_WAY_BACK.test(reason)) return { ...open, update: null, problem: "「投递与面试」里的状态已经在这之后，不需要更新" };
      return FOR_THE_USER.test(reason) ? { ...open, update: null, problem: reason } : { recognized: false, doubt: "kind" };
    }
  }

  public async save(updateId: string, offer?: ApplicationOffer): Promise<NoticeSaveResult> {
    if (!this.#latest) throw new Error("确认内容已失效，请重新检查");
    const { applicationId, companyName, roleName } = await this.#latest.execute(updateId, offer?.replyBy, offer);
    return { applicationId: applicationId!, companyName, roleName, ...this.source.undo?.has(updateId) ? { undoId: updateId } : {} };
  }

  public async undo(undoId: string): Promise<NoticeUndoResult> {
    const result = await this.source.undo?.undo(undoId) ?? { status: "gone" as const };
    if (result.status === "undone") this.#latest?.forget(undoId);
    return result;
  }

  /** No input while the user has to say which saved round it is, or when no time can be told. */
  async #inputFor(
    { update: read, about }: NoticeReading, target: NoticeTarget, references: TrackerReferences,
    chosen: string | undefined, receivedAt: string | undefined, off: CallOff | null,
  ): Promise<{ input: MailUpdateInput | null; plan: RoundPlan }> {
    const update = read!;
    if (!("applicationId" in target)) {
      const plan: RoundPlan = update.change === "interview_changed"
        ? updateForRounds(update, this.#context(about, [], references, chosen, receivedAt)) : { update };
      return { input: plan.update && { ...plan.update, newApplication: target }, plan };
    }
    const rounds = await this.source.interviews.list(target.applicationId);
    if (off?.waiting) return { input: null, plan: { update: null } };
    if (off) {
      const both = calledOffUpdate(update, off, rounds, references, this.source.deviceZone);
      return { input: { ...both, applicationRef: references.application(target.applicationId) }, plan: { update: both } };
    }
    const { status } = await this.source.applications.getApplication(target.applicationId);
    // A test in the middle of the interviews is a task, no step back.
    const testLater = update.change === "screening" && update.deadline && ["interviewing", "offer"].includes(status);
    const plan: RoundPlan = testLater ? { update: { ...update, change: "deadline_only" as const } }
      : updateForRounds(update, this.#context(about, rounds, references, chosen, receivedAt));
    return { input: plan.update && { ...plan.update, applicationRef: references.application(target.applicationId) }, plan };
  }

  #context(
    about: NoticeReading["about"], rounds: readonly InterviewRound[], references: TrackerReferences,
    chosen: string | undefined, receivedAt: string | undefined,
  ): RoundContext {
    const now = (this.source.now ?? Date.now)();
    return { about, rounds, references, deviceZone: this.source.deviceZone, now, chosen, receivedAt };
  }
}

export function noticeCheckService(stores: Omit<MailTrackerUpdateSource, "userTexts" | "newApplications" | "deviceZone" | "applications"> & {
  applications: ApplicationSyncStore; jds: JdReader & JdWriter; trackerDetail?: Pick<ApplicationTrackerDetailService, "get">;
  /** Left out where nothing is saved, as by the look into the mailboxes. */
  undo?: NoticeUndo;
}): NoticeCheckService {
  const { trackerDetail } = stores;
  return new NoticeCheckService({
    ...stores, ...trackerDetail ? { statusEvents: async (id) => (await trackerDetail.get(id)).statusEvents } : {},
    newApplications: noticeApplicationWriter({ jobs: stores.jds, applications: stores.applications }),
    deviceZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });
}
