import { namesCompany, namesCompanyInShort, rolesNamed } from "../../../inbox-signals/mail-company.js";
import { mailUpdatePreview } from "../../../inbox-signals/mail-update-approval.js";
import type { MailUpdateInput, NewApplicationNames } from "../../../inbox-signals/mail-update-types.js";
import { readNotice, type NoticeReading } from "../../../inbox-signals/notice-reading.js";
import { noticeSource } from "../../../inbox-signals/notice-source.js";
import type { TrackerReferences } from "../../../inbox-signals/tracker-references.js";
import { isTerminalApplicationStatus } from "../../../tracker/application-status.js";
import type { InterviewRound } from "../../../tracker/child-types.js";
import type { ApplicationRecord } from "../../../tracker/types.js";
import { resolveInstant } from "../../../tracker/zoned-instant.js";
import type {
  NoticeApplicationView, NoticeCheckRequest, NoticeCheckView, NoticeSaveResult, NoticeTarget,
} from "../../shared/types/notices.js";
import type { JdReader, JdWriter } from "../../../api/types.js";
import type { ApplicationSyncStore } from "../application-library/application-sync-store.js";
import { noticeApplicationWriter } from "./notice-application-writer.js";
import { MailTrackerUpdateService, type MailTrackerUpdateSource } from "./mail-tracker-update-service.js";

type Reading = NonNullable<NoticeReading["update"]>;

/** Refusals the user can judge. Any other says that the notice may be read in another way. */
const FOR_THE_USER = /^(?:投递追踪里|这条投递已结束|原文里的截止时间)/u;
const NO_WAY_BACK = /^投递状态不能从/u;

/**
 * Reads a pasted notice on this computer and saves it once the user has checked it in the dialog. No
 * model is asked; what is not certain is left for the Agent.
 */
export class NoticeCheckService {
  /** Belongs to the last check: an older result on the screen can no longer be saved. */
  #latest: MailTrackerUpdateService | undefined;

  public constructor(private readonly source: Omit<MailTrackerUpdateSource, "userTexts">) {}

  public async check({ text, target: chosen }: NoticeCheckRequest): Promise<NoticeCheckView> {
    this.#latest = undefined;
    const reading = readNotice(text, { now: (this.source.now ?? Date.now)(), deviceZone: this.source.deviceZone });
    if (!reading.update) return { recognized: false, doubt: reading.doubt ?? "kind" };
    const saved = (await this.source.applications.listApplications({ limit: 200 })).items.filter((item) => !item.deletedAt);
    const { company, only } = namedIn(text, saved, reading.names.roleName);
    const names = { companyName: reading.names.companyName ?? "", roleName: reading.names.roleName ?? "" };
    const target = chosen ?? (only ? { applicationId: only.id } : company.length === 0 ? names : null);
    const base = { recognized: true as const, applications: choices(saved, company), names, target };
    if (!target || !("applicationId" in target) && !(target.companyName.trim() && target.roleName.trim())) {
      return { ...base, update: null, problem: null };
    }
    const service = new MailTrackerUpdateService({ ...this.source, userTexts: () => [text], pasted: true });
    try {
      const input = await this.#inputFor(reading.update, target, service.references);
      if (!input) return { recognized: false, doubt: "round" };
      const view = await service.prepare(input, true);
      this.#latest = service;
      const { summary, warnings } = mailUpdatePreview(view);
      // The dialog shows the application and the whole text itself.
      const facts = summary.slice(1, -1).filter(({ value }) =>
        value !== view.interview?.timeQuote && value !== "scheduled");
      return { ...base, update: { id: view.id, facts, warnings: warnings ?? [] }, problem: null };
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : "";
      if (NO_WAY_BACK.test(reason)) return { ...base, update: null, problem: "投递追踪里的状态已经在这之后，不需要更新" };
      return FOR_THE_USER.test(reason) ? { ...base, update: null, problem: reason } : { recognized: false, doubt: "kind" };
    }
  }

  public async save(updateId: string): Promise<NoticeSaveResult> {
    if (!this.#latest) throw new Error("确认内容已失效，请重新检查");
    const { applicationId, companyName, roleName } = await this.#latest.execute(updateId);
    return { applicationId: applicationId!, companyName, roleName };
  }

  /** Null when the notice could mean more than one of the saved rounds. */
  async #inputFor(update: Reading, target: NoticeTarget, references: TrackerReferences): Promise<MailUpdateInput | null> {
    if (!("applicationId" in target)) return { ...asNew(update), newApplication: target };
    const rounds = await this.source.interviews.list(target.applicationId);
    const { status } = await this.source.applications.getApplication(target.applicationId);
    // A test in the middle of the interviews is a task, no step back.
    const testLater = update.change === "screening" && update.deadline && ["interviewing", "offer"].includes(status);
    const value = testLater ? { ...update, change: "deadline_only" as const } : forRounds(update, rounds, references);
    return value && { ...value, applicationRef: references.application(target.applicationId) };
  }
}

export function noticeCheckService(stores: Omit<MailTrackerUpdateSource, "userTexts" | "newApplications" | "deviceZone" | "applications"> & {
  applications: ApplicationSyncStore; jds: JdReader & JdWriter;
}): NoticeCheckService {
  return new NoticeCheckService({
    ...stores, newApplications: noticeApplicationWriter({ jobs: stores.jds, applications: stores.applications }),
    deviceZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });
}

/** A changed interview nobody recorded is an interview at the new time. */
function asNew(update: Reading): Reading {
  return update.change === "interview_changed" ? { ...update, change: "interview_invited" } : update;
}

function forRounds(update: Reading, rounds: readonly InterviewRound[], references: TrackerReferences): Reading | null {
  const open = rounds.filter((round) => round.status === "scheduled");
  const about = (round: InterviewRound, change: Reading["change"]): Reading => ({
    ...update, change, interview: { ...update.interview, interviewRef: references.interview(round.id) },
  });
  if (update.change === "interview_changed" || update.change === "interview_canceled") {
    if (open.length > 1) return null;
    if (open[0]) return about(open[0], update.change);
    if (update.change === "interview_canceled") throw new Error("投递追踪里没有这家公司的面试，不需要取消");
    return asNew(update);
  }
  const { interview } = update;
  if (update.change !== "interview_invited" || !interview?.startsAt) return update;
  const same = interview.roundNumber ? rounds.find((round) => round.roundNumber === interview.roundNumber) : undefined;
  const untimed = same ?? (open.length === 1 && !interview.roundNumber ? open[0] : undefined);
  // The round was saved without its time, which this notice names.
  if (untimed?.status === "scheduled" && !untimed.scheduledAt) return about(untimed, "interview_changed");
  const instant = resolveInstant(interview.startsAt, interview.timezone);
  return !same || same.scheduledAt && resolveInstant(same.scheduledAt, same.timezone) === instant ? update : null;
}

/** The applications at the company a notice names, and the one it is about when that is certain. */
function namedIn(text: string, saved: readonly ApplicationRecord[], roleName: string | undefined) {
  const inShort = noticeSource(text) === "user";
  const company = saved.filter((item) => namesCompany([text], item.companyName) ||
    inShort && namesCompanyInShort([text], item.companyName));
  const roles = rolesNamed([text], company.map((item) => item.roleName));
  const role = company.filter((_, index) => roles[index]);
  // A role that is not among the saved ones may be another application.
  const candidates = role.length > 0 || roleName ? role : company;
  const open = candidates.filter((item) => !isTerminalApplicationStatus(item.status));
  const fitting = open.length > 0 ? open : candidates;
  return { company, only: fitting.length === 1 ? fitting[0] : undefined };
}

function choices(saved: readonly ApplicationRecord[], named: readonly ApplicationRecord[]): NoticeApplicationView[] {
  const view = ({ id, companyName, roleName, status }: ApplicationRecord): NoticeApplicationView =>
    ({ id, companyName, roleName, status });
  return [...named, ...saved.filter((item) => !named.includes(item))].map(view);
}
