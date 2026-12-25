import { readOfferTerms, type OfferTerms } from "../../../inbox-signals/notice-offer.js";
import { companyFinder, namesCompanyInShort, relatedCompany, rolesNamed } from "../../../inbox-signals/mail-company.js";
import { mailUpdatePreview } from "../../../inbox-signals/mail-update-approval.js";
import type { MailUpdateInput } from "../../../inbox-signals/mail-update-types.js";
import { readNotice, type NoticeReading } from "../../../inbox-signals/notice-reading.js";
import { noticeSource } from "../../../inbox-signals/notice-source.js";
import { savedApplications } from "../../../inbox-signals/saved-applications.js";
import type { TrackerReferences } from "../../../inbox-signals/tracker-references.js";
import { isTerminalApplicationStatus } from "../../../tracker/application-status.js";
import { localDay } from "../../../tracker/deadlines.js";
import type { ApplicationStatusEvent, InterviewRound } from "../../../tracker/child-types.js";
import { emptyOffer, type ApplicationOffer } from "../../../tracker/offer.js";
import type { ApplicationRecord } from "../../../tracker/types.js";
import type {
  NoticeApplicationView, NoticeCheckRequest, NoticeCheckView, NoticeSaveResult, NoticeTarget, NoticeUndoResult,
} from "../../shared/types/notices.js";
import type { JdReader, JdWriter } from "../../../api/types.js";
import type { ApplicationSyncStore } from "../application-library/application-sync-store.js";
import { hostLanguage } from "../host-language.js";
import type { ApplicationTrackerDetailService } from "../tracker/application-tracker-detail-service.js";
import { noticeApplicationWriter } from "./notice-application-writer.js";
import { alreadyRecorded } from "./notice-known.js";
import { NoticeUndo } from "./notice-undo.js";
import { MailTrackerUpdateService, type MailTrackerUpdateSource } from "./mail-tracker-update-service.js";
import { asNewInterview, updateForRounds, type RoundContext, type RoundPlan } from "./notice-round.js";
import { roundChoices } from "./notice-round-choices.js";

/** Refusals the user can judge. Any other says that the notice may be read in another way. */
const FOR_THE_USER = /^(?:「投递与面试」里|这条投递已结束|这条投递已经拿到 Offer|原文里的截止时间)/u;
const NO_WAY_BACK = /^投递状态不能从/u;
const COMPUTED = "新时间是按记录里原来的时间推算的，请对照原文核对";
const CHANGED_LATELY = "这场面试刚改过。如果就是按这条通知改的，请不要再保存一次";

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
  public async check({ text, target: chosen, round }: NoticeCheckRequest, receivedAt?: string): Promise<NoticeCheckView> {
    this.#latest = undefined;
    const run = ++this.#checks;
    const reading = readNotice(text, {
      now: (this.source.now ?? Date.now)(), deviceZone: this.source.deviceZone, language: hostLanguage() === "en-US" ? "en" : "zh",
    });
    if (!reading.update) return { recognized: false, doubt: reading.doubt ?? "kind" };
    const saved = (await savedApplications(this.source.applications)).filter((item) => !item.deletedAt);
    const { company, only } = namedIn(text, saved, reading.names);
    const names = { companyName: reading.names.companyName ?? "", roleName: reading.names.roleName ?? "" };
    // "您的面试改到周五" names no company; most likely it is one of the saved ones.
    const unknown = company.length === 0 && (names.companyName || saved.length === 0);
    const target = chosen ?? (only ? { applicationId: only.id } : unknown ? names : null);
    const base = { recognized: true as const, applications: choices(saved, company), names, target };
    if (!target || !("applicationId" in target) && !(target.companyName.trim() && target.roleName.trim())) {
      return { ...base, update: null, problem: null };
    }
    const application = target && "applicationId" in target ? saved.find((item) => item.id === target.applicationId) : undefined;
    if (receivedAt && application && await alreadyRecorded({
      application, receivedAt, reading, text, now: (this.source.now ?? Date.now)(), deviceZone: this.source.deviceZone,
      reminders: (id) => this.source.reminderProposals.list(id), interviews: (id) => this.source.interviews.list(id),
      events: async (id) => await this.source.statusEvents?.(id) ?? [],
    })) return { ...base, update: null, problem: null, known: true };
    const { undo } = this.source;
    const service = new MailTrackerUpdateService({
      ...this.source, userTexts: () => [text], pasted: true, ...undo ? { observe: (id) => undo.observe(id) } : {},
    });
    try {
      const { input, plan } = await this.#inputFor(reading, target, service.references, round, receivedAt);
      const pick = plan.pick ? { pick: roundChoices(plan.pick, reading, this.source.deviceZone, application?.companyName ?? "", receivedAt) } : {};
      // The user may have to choose another application, so the list stays.
      if (!input) return { ...base, ...pick, update: null, problem: plan.problem ?? null };
      const terms = reading.update.change === "offer"
        ? readOfferTerms(text, localDay((this.source.now ?? Date.now)())) : undefined;
      const view = await service.prepare(input, true, Boolean(terms && Object.keys(terms).length));
      // The answer to an earlier text can come last; what the user sees stays the one to save.
      if (run === this.#checks) this.#latest = service;
      const { summary, warnings } = mailUpdatePreview(view);
      // The dialog shows the application and the whole text itself.
      const facts = summary.slice(1, -1).filter(({ value }) =>
        value !== view.interview?.timeQuote && value !== "scheduled");
      const stored = saved.find((item) => item.id === view.applicationId)?.offer;
      return {
        ...base, ...pick, problem: null,
        update: { id: view.id, facts, warnings: [...warnings ?? [], ...plan.computed ? [COMPUTED] : [], ...plan.changedLately ? [CHANGED_LATELY] : []] },
        ...terms ? { offer: offerFields(stored ?? emptyOffer(), terms, view.deadline?.dueAt) } : {},
      };
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : "";
      if (NO_WAY_BACK.test(reason)) return { ...base, update: null, problem: "「投递与面试」里的状态已经在这之后，不需要更新" };
      return FOR_THE_USER.test(reason) ? { ...base, update: null, problem: reason } : { recognized: false, doubt: "kind" };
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
    chosen: string | undefined, receivedAt: string | undefined,
  ): Promise<{ input: MailUpdateInput | null; plan: RoundPlan }> {
    const update = read!;
    if (!("applicationId" in target)) {
      const plan: RoundPlan = update.change === "interview_changed"
        ? updateForRounds(update, this.#context(about, [], references, chosen, receivedAt)) : { update };
      return { input: plan.update && { ...plan.update, newApplication: target }, plan };
    }
    const rounds = await this.source.interviews.list(target.applicationId);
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
  syncStore?: ConstructorParameters<typeof NoticeUndo>[0];
}): NoticeCheckService {
  const { trackerDetail, syncStore } = stores;
  return new NoticeCheckService({
    ...stores, ...trackerDetail ? { statusEvents: async (id) => (await trackerDetail.get(id)).statusEvents } : {},
    ...syncStore ? { undo: new NoticeUndo(syncStore, stores.applications) } : {},
    newApplications: noticeApplicationWriter({ jobs: stores.jds, applications: stores.applications }),
    deviceZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });
}

/** What the notice says over what is stored; what it does not say stays as it was. */
function offerFields(
  stored: ApplicationOffer, terms: OfferTerms, dueAt: string | undefined,
): { values: ApplicationOffer; periodUnknown: boolean } {
  const { salaryPeriod, ...read } = terms;
  const values: ApplicationOffer = {
    ...stored, ...read, ...salaryPeriod ? { salaryPeriod } : {}, ...dueAt ? { replyBy: localDay(dueAt) } : {},
  };
  return { values, periodUnknown: terms.salary !== undefined && !salaryPeriod };
}

/** The applications at the company a notice names, and the one it is about when that is certain. */
function namedIn(text: string, saved: readonly ApplicationRecord[], names: NoticeReading["names"]) {
  const inShort = noticeSource(text) === "user";
  const from = names.companyName;
  const named = companyFinder([text]);
  const company = saved.filter((item) => named(item.companyName) ||
    inShort && namesCompanyInShort([text], item.companyName) || from && relatedCompany(from, item.companyName));
  // An address in the park of another employer names that one too; the sender counts.
  const sent = from ? company.filter((item) => relatedCompany(from, item.companyName)) : company;
  const roles = rolesNamed([text], sent.map((item) => item.roleName));
  const role = sent.filter((_, index) => roles[index]);
  // A role that is not among the saved ones may be another application.
  const candidates = role.length > 0 || names.roleName ? role : sent;
  const open = candidates.filter((item) => !isTerminalApplicationStatus(item.status));
  const fitting = open.length > 0 ? open : candidates;
  return { company, only: fitting.length === 1 ? fitting[0] : undefined };
}

function choices(saved: readonly ApplicationRecord[], named: readonly ApplicationRecord[]): NoticeApplicationView[] {
  const view = ({ id, companyName, roleName, status }: ApplicationRecord): NoticeApplicationView =>
    ({ id, companyName, roleName, status });
  return [...named, ...saved.filter((item) => !named.includes(item))].map(view);
}
