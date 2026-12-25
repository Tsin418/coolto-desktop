import { onScopeDispose, shallowReadonly, shallowRef } from "vue";

import type { ApplicationRecord, InterviewRound, Reminder } from "@desktop/types";
import type { OfferWrapUp } from "../../../../tracker/offer-wrap-up.js";
import type { TodayResult } from "../../../../tracker/today-agenda.js";
import type { CancelReason } from "../tracker/cancel-reasons";
import { ipcErrorText } from "../app/ipc-error-text";
import { translate, translateFormat } from "../i18n/locale";
import { announce } from "../lib/announce";
import { desktopApi } from "../lib/desktop-api";
import type { TodayReminder } from "../../../../tracker/today-agenda.js";
import { bookedWork } from "./booking-writes";
import { acceptWork, followedUpWork, giveUpWork, wrapUpWork } from "./today-bulk-work";
import { awaitOfferWork, missedWork, outcomeWork, type InterviewOutcome } from "./today-interview-work";
import { saveNote, saveReminder } from "./today-writes";

/** What was just done, and how to take it back; the row it was done on is gone by then. */
export interface TodayDone {
  text: string;
  undo?: () => Promise<void>;
  /** The application to open for what comes after, such as writing down the next round. */
  next?: string;
  /** The application whose last round may be over: waiting for the offer is the other thing to do next. */
  offer?: string;
  /** The round that just ended; the details open at the schedule, next to it. */
  round?: string;
  /** Says what did not work; it stays until it is closed. */
  stays?: true;
}
/** Long enough to read it and to press 撤销; afterwards it would only cover the list. */
export const DONE_SHOWN_MS = 12_000;
export type { InterviewOutcome };

type Ended = Pick<TodayResult, "application" | "interview">;

/** What was saved by one click can be taken back. */
export function useTodayActions(reload: () => Promise<void>) {
  /** The rows that are being saved or wait for it. */
  const busy = shallowRef<ReadonlySet<string>>(new Set());
  const error = shallowRef<string>();
  const done = shallowRef<TodayDone>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let queue: Promise<unknown> = Promise.resolve();
  onScopeDispose(() => clearTimeout(timer));

  function show(result: TodayDone): void {
    clearTimeout(timer);
    done.value = result;
    announce(result.text);
    if (result.stays) return;
    timer = setTimeout(() => { done.value = undefined; }, DONE_SHOWN_MS);
    // Under Node (tests) it would keep the process alive; browsers have no unref.
    (timer as unknown as { unref?(): void }).unref?.();
  }

  /** Clicks on several rows are saved one after the other; only a second one on the same row is dropped. */
  function run(ids: readonly string[], work: () => Promise<TodayDone>): Promise<boolean> {
    if (ids.some((id) => busy.value.has(id))) return Promise.resolve(false);
    busy.value = new Set([...busy.value, ...ids]);
    clearTimeout(timer);
    error.value = undefined;
    done.value = undefined;
    const turn = queue.then(async () => {
      try {
        show(await work());
        return true;
      } catch (cause: unknown) {
        error.value = ipcErrorText(cause, "没有保存，请重试");
        return false;
      } finally {
        await reload();
        busy.value = new Set([...busy.value].filter((id) => !ids.includes(id)));
      }
    });
    queue = turn;
    return turn;
  }

  const finishInterview = (item: Ended, outcome: InterviewOutcome) =>
    run([item.interview.id], () => outcomeWork(item, outcome));

  const missInterview = (item: Ended, reason: CancelReason) =>
    run([item.interview.id], () => missedWork(item, reason));

  async function awaitOffer(applicationId: string, round: string): Promise<void> {
    const passed = done.value;
    // Not saved: what was recorded before can still be taken back.
    if (!await run([round], () => awaitOfferWork(applicationId, round, passed?.undo))) done.value = passed;
  }

  const writeReview = ({ application, interview }: TodayResult, content: string) => run([interview.id], async () => {
    await saveNote(application.id, { interviewRoundId: interview.id, noteType: "interview", content });
    return { text: translate("复盘已保存到这一轮面试") };
  });

  const finishReminder = (reminder: Reminder) => run([reminder.id], async () => {
    await saveReminder(reminder, { status: "dismissed" });
    return { text: translate("提醒已完成"), undo: () => saveReminder(reminder, {}) };
  });

  const snooze = (reminder: Reminder, until: number, label: string) => run([reminder.id], async () => {
    await saveReminder(reminder, { status: "scheduled", remindAt: new Date(until).toISOString(), deliveredAt: null });
    return { text: translateFormat("下次提醒：{time}", { time: label }), undo: () => saveReminder(reminder, {}) };
  });

  const markFollowedUp = (applications: readonly ApplicationRecord[]) =>
    run(applications.map(({ id }) => id), () => followedUpWork(applications));

  const giveUp = (applications: readonly ApplicationRecord[]) =>
    run(applications.map(({ id }) => id), () => giveUpWork(applications));

  const mute = (interview: InterviewRound, muted: boolean) => run([interview.id], async () => {
    await desktopApi.tracker.muteInterview({ interviewId: interview.id, muted });
    return { text: translate(muted ? "这场面试不再提醒" : "会在面试前 1 天和 1 小时提醒") };
  });

  const muteDeadline = (key: string, muted: boolean) => run([key], async () => {
    await desktopApi.tracker.muteInterview({ interviewId: key, muted });
    return { text: translate(muted ? "这个截止时间不再提醒" : "会在截止前 1 天和当天早上提醒") };
  });

  const acceptOffer = (offer: ApplicationRecord) => run([offer.id], () => acceptWork(offer));

  /** Declines the other offers and calls off the other interviews, after one offer was accepted. */
  const wrapUp = (offers: readonly ApplicationRecord[], interviews: OfferWrapUp["interviews"]) =>
    run([...offers.map(({ id }) => id), ...interviews.map((item) => item.interview.id)],
      () => wrapUpWork(offers, interviews));

  const bookInterview = (item: TodayReminder, at: string, rounds: readonly InterviewRound[]) =>
    run([item.reminder.id], () => bookedWork(item.application, item.reminder, at, rounds));

  /** Opens a link or copies a number; nothing is saved. */
  async function use(work: () => Promise<unknown>, fallback: string): Promise<void> {
    error.value = undefined;
    try { await work(); } catch (cause: unknown) { error.value = ipcErrorText(cause, fallback); }
  }

  async function undo(): Promise<void> {
    const last = done.value;
    if (!last?.undo) return;
    const back = await run(["undo"], async () => { await last.undo!(); return { text: translate("已撤销") }; });
    // What is left of it can be tried again.
    if (!back) done.value = last;
  }

  return {
    busy: shallowReadonly(busy), done: shallowReadonly(done), error: shallowReadonly(error),
    /** What was done, and its 撤销, may be waiting behind an error. */
    dismiss: () => { if (error.value) error.value = undefined; else done.value = undefined; },
    acceptOffer, awaitOffer, bookInterview, finishInterview, finishReminder, giveUp, markFollowedUp, missInterview, mute, muteDeadline, snooze, undo,
    use, wrapUp, writeReview,
  };
}
