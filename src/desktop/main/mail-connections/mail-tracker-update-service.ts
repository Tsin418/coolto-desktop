import { isDeepStrictEqual } from "node:util";

import { uuidV7 } from "../../../agent-task/uuid-v7.js";
import { assertNewInterview, mailStatusPath } from "../../../inbox-signals/mail-tracker-rules.js";
import { namesCompany, requireQuote } from "../../../inbox-signals/mail-update-evidence.js";
import { interviewFromMail } from "../../../inbox-signals/mail-update-interview.js";
import type {
  MailApplicationMatch, MailChange, MailUpdateInput, MailUpdateView,
} from "../../../inbox-signals/mail-update-types.js";
import type { InterviewRound } from "../../../tracker/child-types.js";
import type { ApplicationRecord, ApplicationStatus } from "../../../tracker/types.js";
import { isIanaTimeZone, wallTimeOf } from "../../../tracker/zoned-instant.js";
import { confirmedApplicationUpdate } from "../agent-task/inbox-signal-application-service.js";
import type { ApplicationSyncStore } from "../application-library/application-sync-store.js";
import type { InterviewProposalService } from "../tracker/interview-proposal-service.js";
import { validateInterview } from "../tracker/interview-sync-mapping.js";
import type { InterviewSyncStore } from "../tracker/interview-sync-store.js";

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

  public constructor(private readonly input: {
    applications: Pick<ApplicationSyncStore, "listApplications" | "getApplication" | "transitionApplication" | "updateApplication">;
    interviews: Pick<InterviewSyncStore, "list" | "get">;
    interviewProposals: InterviewProposalService;
    /** What the user sent in this conversation, oldest first: the only source of facts. */
    userTexts(): string[];
    deviceZone: string;
    now?: () => number;
  }) {}

  public async search(query: { query?: string }): Promise<{ items: MailApplicationMatch[]; total: number }> {
    const page = await this.input.applications.listApplications({ ...query, limit: 200 });
    const texts = this.input.userTexts();
    const matches = page.items.filter((item) => !item.deletedAt)
      .map((item) => ({ item, namedInMail: namesCompany(texts, item.companyName) }))
      .sort((left, right) => Number(right.namedInMail) - Number(left.namedInMail));
    const items = await Promise.all(matches.slice(0, 20).map(async ({ item, namedInMail }) => ({
      applicationRef: reference(this.#applicationRefs, "app", item.id),
      companyName: item.companyName, roleName: item.roleName, status: item.status,
      appliedAt: item.appliedAt, pendingConfirmation: item.pendingConfirmation, namedInMail,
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
    const clearPendingConfirmation = value.change === "application_confirmed" && application.pendingConfirmation;
    if (statusPath.length === 0 && !interview && !clearPendingConfirmation) {
      throw new Error("投递追踪里已经是这个状态，没有需要更新的内容");
    }
    const view: MailUpdateView = {
      id: uuidV7(), applicationId: application.id,
      companyName: application.companyName, roleName: application.roleName,
      evidenceQuotes: value.evidenceQuotes.map((quote) => quote.trim()),
      currentStatus: application.status, statusPath, clearPendingConfirmation,
      interview: interview && { current: interview.current, next: interview.next, timeQuote: interview.timeQuote },
      notes: [...namesCompany(mails, application.companyName) ? [] : ["company_not_named" as const], ...interview?.notes ?? []],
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
    update.done = true;
    return structuredClone(view);
  }

  async #interview(value: MailUpdateInput, application: ApplicationRecord, texts: string[]) {
    const canceled = value.change === "interview_canceled";
    const existing = canceled || value.change === "interview_changed";
    if (!existing && (value.change !== "interview_invited" || !value.interview?.startsAt)) return null;
    const rounds = await this.input.interviews.list(application.id);
    let current: InterviewRound | null = null;
    if (existing) {
      const id = this.#resolve(this.#interviewRefs, value.interview?.interviewRef ?? "");
      current = rounds.find((round) => round.id === id) ?? null;
      if (!current) throw new Error("这场面试不属于所选的投递，请重新查找");
    }
    const interview = interviewFromMail({
      value: value.interview ?? {}, current, canceled, rounds, texts,
      deviceZone: this.input.deviceZone, now: (this.input.now ?? Date.now)(),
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

function reference(references: Map<string, string>, prefix: string, id: string): string {
  const known = references.get(id) ?? `${prefix}_${references.size + 1}`;
  references.set(id, known);
  return known;
}
