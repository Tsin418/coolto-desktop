import { isDeepStrictEqual } from "node:util";

import { uuidV7 } from "../../../agent-task/uuid-v7.js";
import { comparable, sameCompany } from "../../../inbox-signals/mail-company.js";
import { assertNewInterview } from "../../../inbox-signals/mail-tracker-rules.js";
import { deadlineFromMail } from "../../../inbox-signals/mail-update-deadline.js";
import { requireQuote } from "../../../inbox-signals/mail-update-evidence.js";
import { matchNotes, suspicionNotes } from "../../../inbox-signals/mail-update-notes.js";
import type {
  MailDeadline, MailUpdateInput, MailUpdateNote, MailUpdateView, NewApplicationNames, NoticeSource,
} from "../../../inbox-signals/mail-update-types.js";
import { countsFromToday, noticeSource } from "../../../inbox-signals/notice-source.js";
import { TrackerReferences } from "../../../inbox-signals/tracker-references.js";
import { interviewClashes } from "../../../inbox-signals/tracker-schedule.js";
import type { ReminderInput } from "../../../tracker/child-types.js";
import type { ApplicationRecord } from "../../../tracker/types.js";
import { wallTimeOf } from "../../../tracker/zoned-instant.js";
import { confirmedApplicationUpdate } from "../agent-task/inbox-signal-application-service.js";
import type { ApplicationSyncStore } from "../application-library/application-sync-store.js";
import type { InterviewProposalService } from "../tracker/interview-proposal-service.js";
import type { InterviewSyncStore } from "../tracker/interview-sync-store.js";
import type { ReminderProposalService } from "../tracker/reminder-proposal-service.js";
import { finishedRound, interviewChange, statusSteps } from "./mail-update-changes.js";
import type { NoticeApplicationWriter } from "./notice-application-writer.js";
import { searchTracker, type TrackerSearchResult } from "./tracker-search.js";

export type { MailUpdateInput } from "../../../inbox-signals/mail-update-types.js";

export interface MailTrackerUpdateSource {
  applications: Pick<ApplicationSyncStore, "listApplications" | "getApplication" | "transitionApplication" | "updateApplication">;
  interviews: Pick<InterviewSyncStore, "list" | "get">;
  interviewProposals: InterviewProposalService;
  reminderProposals: ReminderProposalService;
  newApplications?: NoticeApplicationWriter;
  /** What the user sent in this conversation, oldest first: the only source of facts. */
  userTexts(): string[];
  /** The text was pasted as a notice, also when it reads like the user's own words. */
  pasted?: boolean;
  deviceZone: string;
  now?: () => number;
}

type Subject = Pick<ApplicationRecord, "companyName" | "roleName" | "status" | "pendingConfirmation" | "deletedAt"> & { id: string | null };
interface StoredUpdate { view: MailUpdateView; application: ApplicationRecord | null; done: boolean }

/** Turns news about an application into one Tracker change that waits for the user's approval. */
export class MailTrackerUpdateService {
  public readonly references = new TrackerReferences();
  readonly #updates = new Map<string, StoredUpdate>();
  readonly #disputed = new Set<string>();

  public constructor(private readonly input: MailTrackerUpdateSource) {}

  public search(query: { query?: string; days?: number }): Promise<TrackerSearchResult> {
    const { applications, interviews, reminderProposals, deviceZone } = this.input;
    return searchTracker({
      applications, interviews, reminders: reminderProposals, references: this.references,
      userTexts: () => this.input.userTexts(), deviceZone, now: () => this.#now(),
    }, query);
  }

  /** `namesGiven`: the user typed the company and role of a new application, so no text has to contain them. */
  public async prepare(value: MailUpdateInput, namesGiven = false): Promise<MailUpdateView> {
    const texts = this.input.userTexts();
    const sources = value.evidenceQuotes.map((quote) => requireQuote(texts, quote, "evidenceQuotes "));
    if (sources.length === 0) throw new Error("evidenceQuotes 至少需要一段原文");
    const source = strongest(sources.map((text) => this.#sourceOf(text)));
    const saved = (await this.input.applications.listApplications({ limit: 200 })).items;
    const application = value.applicationRef
      ? await this.input.applications.getApplication(this.references.applicationId(value.applicationRef)) : null;
    const subject: Subject = application ?? newSubject(value.newApplication, saved, namesGiven ? null : texts);
    const { deviceZone } = this.input;
    const reading = { texts, deviceZone, now: this.#now(), disputed: this.#dispute };
    const rounds = application ? await this.input.interviews.list(application.id) : [];
    const statusPath = statusSteps(value.change, subject.status);
    const interview = interviewChange(value, rounds, this.references, reading);
    const finished = finishedRound(value, rounds, this.references);
    const { deadline, notes: deadlineNotes } = value.deadline
      ? await this.#deadline(value.deadline, application?.id, reading) : { deadline: null, notes: [] };
    const clearPendingConfirmation = value.change === "application_confirmed" && subject.pendingConfirmation;
    if (application && statusPath.length === 0 && !interview && !finished && !deadline && !clearPendingConfirmation) {
      throw new Error(deadlineNotes.includes("deadline_passed")
        ? "原文里的截止时间已经过去，没有需要更新的内容" : "投递追踪里已经是这个状态，没有需要更新的内容");
    }
    const clashes = interview ? interviewClashes({ applications: saved, interviews: await this.input.interviews.list() },
      { ...interview.next, scheduledAt: interview.next.scheduledAt ?? null, durationMinutes: interview.next.durationMinutes ?? null },
      interview.current?.id ?? null) : [];
    const view: MailUpdateView = {
      id: uuidV7(), applicationId: subject.id, companyName: subject.companyName, roleName: subject.roleName,
      source, evidenceQuotes: value.evidenceQuotes.map((quote) => quote.trim()),
      currentStatus: subject.status, statusPath, clearPendingConfirmation,
      interview: interview && { current: interview.current, next: interview.next, timeQuote: interview.timeQuote },
      finished, deadline, clashes,
      notes: this.#notes(source, [
        ...namesGiven ? [] : matchNotes(sources, subject, saved, source),
        ...interview?.notes ?? [], ...this.#undated(source, texts, value), ...deadlineNotes, ...suspicionNotes(sources),
      ]),
    };
    this.#updates.set(view.id, { view: structuredClone(view), application, done: false });
    return view;
  }

  public async execute(id: string): Promise<MailUpdateView> {
    const update = this.#updates.get(id);
    if (!update) throw new Error("确认内容已失效，请重新检查");
    const { view } = update;
    if (update.done) return structuredClone(view);
    const { applications, interviews, interviewProposals, reminderProposals } = this.input;
    for (const round of [view.interview?.current, view.finished]) {
      if (round && !isDeepStrictEqual(await interviews.get(round.id), round)) throw changed();
    }
    const { applicationId } = view;
    if (applicationId && !isDeepStrictEqual(await applications.getApplication(applicationId), update.application)) throw changed();
    // Checked again: another round may have been added while the card waited. No status moves then.
    if (applicationId && view.interview && !view.interview.current) {
      assertNewInterview(await interviews.list(applicationId), view.interview.next);
    }
    const application = update.application ?? await this.input.newApplications?.create(view, view.source === "mail");
    if (!application) throw new Error("这里不能新建投递，请先在投递追踪里记录");
    // A second attempt after a failure below goes on with the application that is saved now.
    Object.assign(view, { applicationId: application.id });
    update.application = application;
    if (view.clearPendingConfirmation) {
      await applications.updateApplication(application.id, confirmedApplicationUpdate(application));
    }
    for (const toStatus of view.statusPath) {
      await applications.transitionApplication(application.id, { toStatus, reason: view.evidenceQuotes[0]!.slice(0, 500) });
    }
    if (view.finished) {
      const { id: roundId, roundNumber, interviewType, scheduledAt, timezone, durationMinutes, locationOrLink, interviewer } = view.finished;
      await interviewProposals.execute((await interviewProposals.prepareUpdate(roundId, {
        roundNumber, interviewType, scheduledAt, timezone, durationMinutes, locationOrLink, interviewer, status: "completed",
      })).id);
    }
    if (view.interview) {
      const { current, next } = view.interview;
      await interviewProposals.execute((current ? await interviewProposals.prepareUpdate(current.id, next)
        : await interviewProposals.prepareCreate(application.id, next)).id);
    }
    if (view.deadline) {
      await reminderProposals.execute((await reminderProposals.prepareCreate(application.id,
        reminderInput(view.deadline, this.input.deviceZone))).id);
    }
    update.done = true;
    return structuredClone(view);
  }

  async #deadline(
    value: NonNullable<MailUpdateInput["deadline"]>, applicationId: string | undefined,
    reading: Parameters<typeof deadlineFromMail>[1],
  ): Promise<{ deadline: MailDeadline | null; notes: MailUpdateNote[] }> {
    const found = deadlineFromMail(value, reading);
    const saved = applicationId ? await this.input.reminderProposals.list(applicationId) : [];
    const known = found.deadline && saved.some((item) => item.status === "scheduled" &&
      Date.parse(item.remindAt) === Date.parse(found.deadline!.remindAt) && sameTask(item.title, found.deadline!.title));
    return known ? { deadline: null, notes: [] } : found;
  }

  #sourceOf(text: string): NoticeSource {
    const source = noticeSource(text);
    return source === "user" && this.input.pasted ? "message" : source;
  }

  /** "明天" in a message that does not say when it was sent. */
  #undated(source: NoticeSource, texts: string[], value: MailUpdateInput): MailUpdateNote[] {
    const today = wallTimeOf(new Date(this.#now()).toISOString(), this.input.deviceZone).slice(0, 10);
    return source === "message" && [value.interview?.timeQuote, value.deadline?.timeQuote].some((quote) =>
      quote && this.#sourceOf(requireQuote(texts, quote, "timeQuote ")) === "message" && countsFromToday(quote, today))
      ? ["day_from_today"] : [];
  }

  /** Nobody tells the app in which zone they are; the card shows the zone with the time. */
  #notes(source: NoticeSource, notes: MailUpdateNote[]): MailUpdateNote[] {
    return [...new Set(notes)].filter((note) => source !== "user" || note !== "zone_not_stated");
  }

  #now(): number { return (this.input.now ?? Date.now)(); }

  /** The Agent may be right and the host wrong, so a value given twice reaches the card, with a warning. */
  readonly #dispute = (problem: string | null, value: string): boolean => {
    if (!problem) return false;
    if (this.#disputed.has(value)) return true;
    this.#disputed.add(value);
    throw new Error(`${problem}。请改正；确认原值无误时再用同样的内容调用一次，卡片会提醒用户核对`);
  };
}

/** An application the tracker does not know yet; `texts` have to name its company and role. */
function newSubject(
  names: NewApplicationNames | undefined, saved: readonly ApplicationRecord[], texts: string[] | null,
): Subject {
  const [companyName, roleName] = [names?.companyName, names?.roleName].map((value) => value?.replace(/\s+/gu, " ").trim());
  if (!companyName || !roleName) throw new Error("请填写 applicationRef，或在投递追踪里没有这条投递时填写 newApplication 的公司和岗位");
  if (texts) {
    requireQuote(texts, companyName, "newApplication.companyName ");
    requireQuote(texts, roleName, "newApplication.roleName ");
  }
  if (saved.some((item) => !item.deletedAt && sameCompany(item.companyName, companyName) &&
    comparable(item.roleName) === comparable(roleName))) {
    throw new Error(`投递追踪里已经有「${companyName} · ${roleName}」，请选择那条投递`);
  }
  return { id: null, companyName, roleName, status: "applied", pendingConfirmation: false, deletedAt: null };
}

function strongest(sources: readonly NoticeSource[]): NoticeSource {
  return (["mail", "message", "user"] as const).find((item) => sources.includes(item))!;
}

function changed(): Error { return new Error("投递记录已变化，请重新检查后再确认"); }

/** Two things can be due on one day; the same one is worded alike, before the date in its reminder. */
function sameTask(savedTitle: string, title: string): boolean {
  const [saved, found] = [savedTitle.split(" · ")[0]!, title].map(comparable);
  return saved!.includes(found!) || found!.includes(saved!);
}

function reminderInput(value: MailDeadline, deviceZone: string): ReminderInput {
  const due = value.dueText.replace(` (${deviceZone})`, "");
  return { interviewRoundId: null, title: `${value.title} · ${due}`, remindAt: value.remindAt, status: "scheduled", deliveredAt: null };
}
