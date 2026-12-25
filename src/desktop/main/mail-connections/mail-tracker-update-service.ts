import { isDeepStrictEqual } from "node:util";

import { uuidV7 } from "../../../agent-task/uuid-v7.js";
import { assertNewInterview } from "../../../inbox-signals/mail-tracker-rules.js";
import { deadlineFromMail } from "../../../inbox-signals/mail-update-deadline.js";
import { requireQuote } from "../../../inbox-signals/mail-update-evidence.js";
import { matchNotes, suspicionNotes } from "../../../inbox-signals/mail-update-notes.js";
import type {
  MailDeadline, MailUpdateInput, MailUpdateNote, MailUpdateView, NoticeSource,
} from "../../../inbox-signals/mail-update-types.js";
import { countsFromToday, noticeSource } from "../../../inbox-signals/notice-source.js";
import { savedApplications } from "../../../inbox-signals/saved-applications.js";
import { TrackerReferences } from "../../../inbox-signals/tracker-references.js";
import { clashLines } from "../../../inbox-signals/tracker-schedule.js";
import { localDay } from "../../../tracker/deadlines.js";
import type { ApplicationOffer } from "../../../tracker/offer.js";
import type { ApplicationRecord } from "../../../tracker/types.js";
import { wallTimeOf } from "../../../tracker/zoned-instant.js";
import { confirmedApplicationUpdate } from "../agent-task/inbox-signal-application-service.js";
import type { ApplicationSyncStore } from "../application-library/application-sync-store.js";
import type { InterviewProposalService } from "../tracker/interview-proposal-service.js";
import type { InterviewSyncStore } from "../tracker/interview-sync-store.js";
import type { ReminderProposalService } from "../tracker/reminder-proposal-service.js";
import { aboutTest, finishedRound, interviewChange, statusSteps } from "./mail-update-changes.js";
import { assertNotRecorded, newSubject, reminderInput, sameTask, type UpdateSubject } from "./mail-update-records.js";
import type { NoticeApplicationWriter } from "./notice-application-writer.js";
import { searchTracker, type TrackerSearchResult } from "./tracker-search.js";

export type { MailUpdateInput } from "../../../inbox-signals/mail-update-types.js";

export interface MailTrackerUpdateSource {
  /** Without `atomically` each change is saved on its own. */
  applications: Pick<ApplicationSyncStore, "listApplications" | "getApplication" | "transitionApplication" | "updateApplication">
    & Partial<Pick<ApplicationSyncStore, "atomically">>;
  interviews: Pick<InterviewSyncStore, "list" | "get">;
  interviewProposals: InterviewProposalService;
  reminderProposals: ReminderProposalService;
  newApplications?: NoticeApplicationWriter;
  /** What the user sent in this conversation, oldest first: the only source of facts. */
  userTexts(): string[];
  /** The text was pasted as a notice, also when it reads like the user's own words. */
  pasted?: boolean;
  /** The user typed the time themselves, so no words have to tell it. Never set for the Agent. */
  typed?: boolean;
  /** The day a pasted chat message was sent, as its head line says. */
  sentOn?: string;
  /** Sees what a save is about to write, to take it back later; see NoticeUndo. */
  observe?(updateId: string): () => void;
  deviceZone: string;
  now?: () => number;
}

/** `notice`: the message somebody sent that the update is read from, which may wait for an answer. */
interface StoredUpdate { notice?: string | undefined; view: MailUpdateView; application: ApplicationRecord | null; done: boolean; running?: Promise<void> | undefined }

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

  /**
   * `namesGiven`: the user typed the company and role of a new application, so no text has to contain them.
   * `withTerms`: the terms of an offer are written beside this, so it may change nothing else.
   */
  public async prepare(value: MailUpdateInput, namesGiven = false, withTerms = false): Promise<MailUpdateView> {
    const texts = this.input.userTexts();
    const sources = value.evidenceQuotes.map((quote) => requireQuote(texts, quote, "evidenceQuotes "));
    if (sources.length === 0) throw new Error("evidenceQuotes 至少需要一段原文");
    const source = strongest(sources.map((text) => this.#sourceOf(text)));
    const saved = await savedApplications(this.input.applications);
    const application = value.applicationRef
      ? await this.input.applications.getApplication(this.references.applicationId(value.applicationRef)) : null;
    const subject: UpdateSubject = application ?? newSubject(value.newApplication, saved, namesGiven ? null : texts);
    const { deviceZone } = this.input;
    const reading = { texts, deviceZone, now: this.#now(), disputed: this.#dispute, typed: this.input.typed === true, sentOn: this.input.sentOn };
    const rounds = application ? await this.input.interviews.list(application.id) : [];
    const statusPath = statusSteps(value.change, subject.status, aboutTest(value, rounds, this.references));
    const interview = interviewChange(value, rounds, this.references, reading);
    const finished = finishedRound(value, rounds, this.references);
    const { deadline, notes: deadlineNotes } = value.deadline
      ? await this.#deadline(value.deadline, application?.id, reading) : { deadline: null, notes: [] };
    const clearPendingConfirmation = value.change === "application_confirmed" && subject.pendingConfirmation;
    if (application && !withTerms && statusPath.length === 0 && !interview && !finished && !deadline && !clearPendingConfirmation) {
      throw new Error(deadlineNotes.includes("deadline_passed")
        ? "原文里的截止时间已经过去，没有需要更新的内容" : "「投递与面试」里已经是这个状态，没有需要更新的内容");
    }
    const clashes = interview ? clashLines({ applications: saved, interviews: await this.input.interviews.list() },
      { ...interview.next, scheduledAt: interview.next.scheduledAt ?? null, durationMinutes: interview.next.durationMinutes ?? null },
      { interviewId: interview.current?.id ?? null, applicationId: application?.id ?? null }) : [];
    const view: MailUpdateView = {
      id: uuidV7(), applicationId: subject.id, companyName: subject.companyName, roleName: subject.roleName,
      source, evidenceQuotes: value.evidenceQuotes.map((quote) => quote.trim()),
      currentStatus: subject.status, statusPath, clearPendingConfirmation,
      interview: interview && { current: interview.current, next: interview.next, timeQuote: interview.timeQuote },
      finished, deadline, clashes,
      notes: this.#notes(source, [
        ...suspicionNotes(sources), ...namesGiven ? [] : matchNotes(sources, subject, saved, source),
        ...interview?.notes ?? [], ...this.#undated(source, texts, value), ...deadlineNotes,
      ]),
    };
    const notice = sources.find((text) => this.#sourceOf(text) !== "user");
    this.#updates.set(view.id, { view: structuredClone(view), application, done: false, notice });
    return view;
  }

  /** `replyBy`: the last day to answer as the user left it; a reminder for another day is not saved. */
  public async execute(id: string, replyBy?: string | null, offer?: ApplicationOffer): Promise<MailUpdateView> {
    const update = this.#updates.get(id);
    if (!update) throw new Error("确认内容已失效，请重新检查");
    const due = update.view.deadline;
    // Only this try leaves it out: after a failed one the user may put the day of the notice back.
    const deadline = due && (replyBy === undefined || localDay(due.dueAt) === replyBy) ? due : null;
    // Two presses at once write one time.
    if (!update.done) await (update.running ??= this.#save(update, deadline, offer).finally(() => { update.running = undefined; }));
    return structuredClone(update.view);
  }

  /** After it was taken back, the same card saves nothing any more. */
  public forget(id: string): void { this.#updates.delete(id); }

  /** The message a saved update came from, for the reply to it. */
  public noticeOf(id: string): string | undefined { return this.#updates.get(id)?.notice; }

  /** All of it in one transaction: a kill or a full disk must not leave half of a notice. */
  async #save(update: StoredUpdate, deadline: MailDeadline | null, offer: ApplicationOffer | undefined): Promise<void> {
    let observed: (() => void) | undefined;
    const work = async (): Promise<ApplicationRecord> => {
      const written = await this.#write(update, deadline, offer);
      observed = this.input.observe?.(update.view.id);
      return written;
    };
    const { applications } = this.input;
    const application = await (applications.atomically ? applications.atomically(work) : work());
    observed?.();
    // Only now is a new application there.
    Object.assign(update.view, { applicationId: application.id, deadline });
    update.application = application;
    update.done = true;
  }

  async #write(update: StoredUpdate, deadline: MailDeadline | null, offer: ApplicationOffer | undefined): Promise<ApplicationRecord> {
    const { view } = update;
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
    // Another card may have added it while this one waited.
    if (!update.application) assertNotRecorded(view, await savedApplications(applications));
    const application = update.application ?? await this.input.newApplications?.create(view, view.source === "mail");
    if (!application) throw new Error("这里不能新建投递，请先在「投递与面试」里记录");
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
    // The same notice may have been confirmed somewhere else while this card waited.
    if (deadline && !await this.#reminded(application.id, deadline)) {
      await reminderProposals.execute((await reminderProposals.prepareCreate(application.id,
        reminderInput(deadline, this.input.deviceZone))).id);
    }
    if (offer) {
      const current = await applications.getApplication(application.id);
      await applications.updateApplication(current.id, { ...confirmedApplicationUpdate(current), offer });
    }
    return application;
  }

  async #deadline(
    value: NonNullable<MailUpdateInput["deadline"]>, applicationId: string | undefined,
    reading: Parameters<typeof deadlineFromMail>[1],
  ): Promise<{ deadline: MailDeadline | null; notes: MailUpdateNote[] }> {
    const found = deadlineFromMail(value, reading);
    const known = applicationId && found.deadline && await this.#reminded(applicationId, found.deadline);
    return known ? { deadline: null, notes: [] } : found;
  }

  /** By what is due: the hour of the reminder depends on when the notice was read. */
  async #reminded(applicationId: string, { dueAt, remindAt, title }: MailDeadline): Promise<boolean> {
    return (await this.input.reminderProposals.list(applicationId)).some((item) => sameTask(item.title, title) &&
      (item.dueAt ? Date.parse(item.dueAt) === Date.parse(dueAt)
        : item.status === "scheduled" && Date.parse(item.remindAt) === Date.parse(remindAt)));
  }

  #sourceOf(text: string): NoticeSource {
    const source = noticeSource(text);
    return source === "user" && this.input.pasted ? "message" : source;
  }

  /** "明天" in a message that does not say when it was sent. */
  #undated(source: NoticeSource, texts: string[], value: MailUpdateInput): MailUpdateNote[] {
    const today = wallTimeOf(new Date(this.#now()).toISOString(), this.input.deviceZone).slice(0, 10);
    return source === "message" && !this.input.sentOn && !this.input.typed && [value.interview?.timeQuote, value.deadline?.timeQuote].some((quote) =>
      quote && this.#sourceOf(requireQuote(texts, quote, "timeQuote ")) === "message" && countsFromToday(quote, today))
      ? ["day_from_today"] : [];
  }

  /**
   * Nobody tells the app in which zone they are; the card shows the zone with the time. Most notices
   * leave it out too, so that remark comes last.
   */
  #notes(source: NoticeSource, notes: MailUpdateNote[]): MailUpdateNote[] {
    const [zone, rest] = [notes.includes("zone_not_stated"), notes.filter((note) => note !== "zone_not_stated")];
    return [...new Set(rest), ...zone && source !== "user" ? ["zone_not_stated" as const] : []];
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

function strongest(sources: readonly NoticeSource[]): NoticeSource {
  return (["mail", "message", "user"] as const).find((item) => sources.includes(item))!;
}

function changed(): Error { return new Error("投递记录已变化，请重新检查后再确认"); }
