import { isDeepStrictEqual } from "node:util";

import { uuidV7 } from "../../../agent-task/uuid-v7.js";
import { assertNewInterview, mailStatusPath } from "../../../inbox-signals/mail-tracker-rules.js";
import { comparable, namesCompany, rolesNamed } from "../../../inbox-signals/mail-company.js";
import { deadlineFromMail } from "../../../inbox-signals/mail-update-deadline.js";
import { requireQuote } from "../../../inbox-signals/mail-update-evidence.js";
import { interviewFromMail } from "../../../inbox-signals/mail-update-interview.js";
import { matchNotes, suspicionNotes } from "../../../inbox-signals/mail-update-notes.js";
import type {
  MailApplicationMatch, MailChange, MailDeadline, MailUpdateInput, MailUpdateNote, MailUpdateView,
} from "../../../inbox-signals/mail-update-types.js";
import type { InterviewRound, ReminderInput } from "../../../tracker/child-types.js";
import type { ApplicationRecord, ApplicationStatus } from "../../../tracker/types.js";
import { isIanaTimeZone, wallTimeOf } from "../../../tracker/zoned-instant.js";
import { confirmedApplicationUpdate } from "../agent-task/inbox-signal-application-service.js";
import type { ApplicationSyncStore } from "../application-library/application-sync-store.js";
import type { InterviewProposalService } from "../tracker/interview-proposal-service.js";
import { validateInterview } from "../tracker/interview-sync-mapping.js";
import type { InterviewSyncStore } from "../tracker/interview-sync-store.js";
import type { ReminderProposalService } from "../tracker/reminder-proposal-service.js";

export type { MailUpdateInput } from "../../../inbox-signals/mail-update-types.js";

const TARGET_STATUS: Partial<Record<MailChange, ApplicationStatus>> = {
  screening: "screening", interview_invited: "interviewing", offer: "offer", rejected: "rejected",
};

interface StoredUpdate { view: MailUpdateView; application: ApplicationRecord; done: boolean }

/** Turns a mail the user pasted or dropped into one Tracker change that waits for the user's approval. */
export class MailTrackerUpdateService {
  readonly #applicationRefs = new Map<string, string>();
  readonly #interviewRefs = new Map<string, string>();
  readonly #updates = new Map<string, StoredUpdate>();
  readonly #disputed = new Set<string>();

  public constructor(private readonly input: {
    applications: Pick<ApplicationSyncStore, "listApplications" | "getApplication" | "transitionApplication" | "updateApplication">;
    interviews: Pick<InterviewSyncStore, "list" | "get">;
    interviewProposals: InterviewProposalService;
    reminderProposals: ReminderProposalService;
    /** What the user sent in this conversation, oldest first: the only source of facts. */
    userTexts(): string[];
    deviceZone: string;
    now?: () => number;
  }) {}

  public async search(query: { query?: string }): Promise<{ items: MailApplicationMatch[]; total: number }> {
    const page = await this.input.applications.listApplications({ ...query, limit: 200 });
    const texts = this.input.userTexts();
    const live = page.items.filter((item) => !item.deletedAt);
    const roles = rolesNamed(texts, live.map((item) => item.roleName));
    const matches = live
      .map((item, index) => ({ item, namedInMail: namesCompany(texts, item.companyName), roleInMail: roles[index]! }))
      .sort((left, right) => rank(right) - rank(left));
    const items = await Promise.all(matches.slice(0, 20).map(async ({ item, namedInMail, roleInMail }) => ({
      applicationRef: reference(this.#applicationRefs, "app", item.id),
      companyName: item.companyName, roleName: item.roleName, status: item.status,
      appliedAt: item.appliedAt, pendingConfirmation: item.pendingConfirmation, namedInMail, roleInMail,
      interviews: (await this.input.interviews.list(item.id)).map((round) => ({
        interviewRef: reference(this.#interviewRefs, "round", round.id),
        roundNumber: round.roundNumber, interviewType: round.interviewType,
        startsAt: round.scheduledAt && isIanaTimeZone(round.timezone)
          ? wallTimeOf(round.scheduledAt, round.timezone).replace("T", " ") : round.scheduledAt,
        timezone: round.timezone, status: round.status,
      })),
    })));
    return { items, total: matches.length };
  }

  public async prepare(value: MailUpdateInput): Promise<MailUpdateView> {
    const texts = this.input.userTexts();
    const mails = value.evidenceQuotes.map((quote) => requireQuote(texts, quote, "evidenceQuotes "));
    if (mails.length === 0) throw new Error("evidenceQuotes 至少需要一段邮件原文");
    const application = await this.input.applications.getApplication(this.#resolve(this.#applicationRefs, value.applicationRef));
    const target = TARGET_STATUS[value.change];
    const statusPath = !target || application.status === target ? [] : mailStatusPath(application.status, target);
    const interview = await this.#interview(value, application, texts);
    const { deadline, notes: deadlineNotes } = await this.#deadline(value, application, texts);
    const clearPendingConfirmation = value.change === "application_confirmed" && application.pendingConfirmation;
    if (statusPath.length === 0 && !interview && !deadline && !clearPendingConfirmation) {
      throw new Error(deadlineNotes.includes("deadline_passed")
        ? "邮件里的截止时间已经过去，没有需要更新的内容" : "投递追踪里已经是这个状态，没有需要更新的内容");
    }
    const view: MailUpdateView = {
      id: uuidV7(), applicationId: application.id,
      companyName: application.companyName, roleName: application.roleName,
      evidenceQuotes: value.evidenceQuotes.map((quote) => quote.trim()),
      currentStatus: application.status, statusPath, clearPendingConfirmation,
      interview: interview && { current: interview.current, next: interview.next, timeQuote: interview.timeQuote },
      deadline,
      notes: [...new Set([
        ...matchNotes(mails, application, (await this.input.applications.listApplications({ limit: 200 })).items), ...interview?.notes ?? [], ...deadlineNotes, ...suspicionNotes(mails),
      ])],
    };
    this.#updates.set(view.id, { view: structuredClone(view), application, done: false });
    return view;
  }

  public async execute(id: string): Promise<MailUpdateView> {
    const update = this.#updates.get(id);
    if (!update) throw new Error("确认内容已失效，请重新检查");
    const { view } = update;
    if (update.done) return structuredClone(view);
    const { applications, interviews, interviewProposals } = this.input;
    if (!isDeepStrictEqual(await applications.getApplication(view.applicationId), update.application) ||
        view.interview?.current && !isDeepStrictEqual(await interviews.get(view.interview.current.id), view.interview.current)) {
      throw new Error("投递记录已变化，请重新检查后再确认");
    }
    // Checked again: another round may have been added while the card waited. No status moves then.
    if (view.interview && !view.interview.current) {
      assertNewInterview(await interviews.list(view.applicationId), view.interview.next);
    }
    if (view.clearPendingConfirmation) {
      await applications.updateApplication(view.applicationId, confirmedApplicationUpdate(update.application));
    }
    for (const toStatus of view.statusPath) {
      await applications.transitionApplication(view.applicationId, {
        toStatus, reason: view.evidenceQuotes[0]!.slice(0, 500),
      });
    }
    if (view.interview) {
      const { current, next } = view.interview;
      const child = current ? await interviewProposals.prepareUpdate(current.id, next)
        : await interviewProposals.prepareCreate(view.applicationId, next);
      await interviewProposals.execute(child.id);
    }
    if (view.deadline) {
      const reminder = await this.input.reminderProposals.prepareCreate(view.applicationId, reminderInput(view.deadline, this.input.deviceZone));
      await this.input.reminderProposals.execute(reminder.id);
    }
    update.done = true;
    return structuredClone(view);
  }

  async #deadline(
    value: MailUpdateInput, application: ApplicationRecord, texts: string[],
  ): Promise<{ deadline: MailDeadline | null; notes: MailUpdateNote[] }> {
    if (!value.deadline) return { deadline: null, notes: [] };
    const found = deadlineFromMail(value.deadline, { texts, deviceZone: this.input.deviceZone, now: this.#now(), disputed: this.#dispute });
    const saved = await this.input.reminderProposals.list(application.id);
    const known = found.deadline && saved.some((item) => item.status === "scheduled" &&
      Date.parse(item.remindAt) === Date.parse(found.deadline!.remindAt) && sameTask(item.title, found.deadline!.title));
    return known ? { deadline: null, notes: [] } : found;
  }

  #now(): number { return (this.input.now ?? Date.now)(); }

  /** The Agent may be right and the host wrong, so a value given twice reaches the card, with a warning. */
  readonly #dispute = (problem: string | null, value: string): boolean => {
    if (!problem) return false;
    if (this.#disputed.has(value)) return true;
    this.#disputed.add(value);
    throw new Error(`${problem}。请改正；确认原值无误时再用同样的内容调用一次，卡片会提醒用户核对`);
  };

  async #interview(value: MailUpdateInput, application: ApplicationRecord, texts: string[]) {
    const canceled = value.change === "interview_canceled";
    const existing = canceled || value.change === "interview_changed";
    if (!existing && (value.change !== "interview_invited" || !value.interview?.startsAt)) return null;
    const rounds = await this.input.interviews.list(application.id);
    let current: InterviewRound | null = null;
    if (existing) {
      if (rounds.length === 0) {
        throw new Error(canceled ? "投递追踪里没有这家公司的面试，不需要取消"
          : "投递追踪里还没有这场面试；请用 interview_invited 按新的时间添加");
      }
      const id = this.#resolve(this.#interviewRefs, value.interview?.interviewRef ?? "");
      current = rounds.find((round) => round.id === id) ?? null;
      if (!current) throw new Error("这场面试不属于所选的投递，请重新查找");
    }
    const interview = interviewFromMail({
      value: value.interview ?? {}, current, canceled, rounds, texts,
      deviceZone: this.input.deviceZone, now: this.#now(), disputed: this.#dispute,
    });
    const next = validateInterview(interview.next, current?.timezone);
    if (!current) assertNewInterview(rounds, next);
    return { ...interview, current, next };
  }

  #resolve(references: Map<string, string>, value: string): string {
    const id = [...references].find(([, reference]) => reference === value)?.[0];
    if (!id) throw new Error("请先调用 search_tracked_applications，并使用它返回的 applicationRef / interviewRef");
    return id;
  }
}

/** The company and its role, then the company, then a role that other companies have too. */
function rank(value: { namedInMail: boolean; roleInMail: boolean }): number {
  return Number(value.namedInMail) * 2 + Number(value.roleInMail);
}

/** Two things can be due on one day; the same one is worded alike, before the date in its reminder. */
function sameTask(savedTitle: string, title: string): boolean {
  const [saved, found] = [savedTitle.split(" · ")[0]!, title].map(comparable);
  return saved!.includes(found!) || found!.includes(saved!);
}

function reminderInput(value: MailDeadline, deviceZone: string): ReminderInput {
  const due = value.dueText.replace(` (${deviceZone})`, "");
  return { interviewRoundId: null, title: `${value.title} · ${due}`, remindAt: value.remindAt, status: "scheduled", deliveredAt: null };
}

function reference(references: Map<string, string>, prefix: string, id: string): string {
  const known = references.get(id) ?? `${prefix}_${references.size + 1}`;
  references.set(id, known);
  return known;
}
