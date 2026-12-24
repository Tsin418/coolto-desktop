import { onScopeDispose, shallowReadonly, shallowRef } from "vue";

import type { ApplicationRecord, ApplicationStatus, InterviewRound, Reminder } from "@desktop/types";
import { canTransitionApplication } from "../../../../tracker/application-status.js";
import type { TodayResult } from "../../../../tracker/today-agenda.js";
import { ipcErrorText } from "../app/ipc-error-text";
import { translate, translateFormat } from "../i18n/locale";
import { announce } from "../lib/announce";
import { desktopApi } from "../lib/desktop-api";
import { jobName } from "./today-text";

/** What was just done, and how to take it back; the row it was done on is gone by then. */
export interface TodayDone { text: string; undo?: () => Promise<void> }
/** Long enough to read it and to press 撤销; afterwards it would only cover the list. */
const DONE_SHOWN_MS = 12_000;
export type InterviewOutcome = "advanced" | "rejected" | "waiting";

/** One click is one saved change here, so each one can be taken back. */
export function useTodayActions(reload: () => Promise<void>) {
  /** The row that is being saved. */
  const busyId = shallowRef<string>();
  const error = shallowRef<string>();
  const done = shallowRef<TodayDone>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  onScopeDispose(() => clearTimeout(timer));

  function show(result: TodayDone): void {
    done.value = result;
    announce(result.text);
    timer = setTimeout(() => { done.value = undefined; }, DONE_SHOWN_MS);
    // Under Node (tests) it would keep the process alive; browsers have no unref.
    (timer as unknown as { unref?(): void }).unref?.();
  }

  async function run(id: string, work: () => Promise<TodayDone | void>): Promise<boolean> {
    if (busyId.value) return false;
    busyId.value = id;
    error.value = undefined;
    done.value = undefined;
    clearTimeout(timer);
    try {
      const result = await work();
      if (result) show(result);
      return true;
    } catch (cause: unknown) {
      error.value = ipcErrorText(cause, "没有保存，请重试");
      return false;
    } finally {
      await reload();
      busyId.value = undefined;
    }
  }

  const finishInterview = ({ application, interview }: TodayResult, outcome: InterviewOutcome) =>
    run(interview.id, async () => {
      const target = outcome === "advanced" ? "interviewing" : outcome === "rejected" ? "rejected" : undefined;
      // The status first: when the second save fails the row is still there to press again.
      if (target) await moveTo(application, target);
      await saveInterview(interview, "completed");
      return {
        text: translateFormat(OUTCOME_TEXT[outcome], { job: jobName(application) }),
        undo: async () => {
          if (target && target !== application.status) await transition(application.id, application.status, true);
          await saveInterview(interview, interview.status);
        },
      };
    });

  const writeReview = ({ application, interview }: TodayResult, content: string) => run(interview.id, async () => {
    await saveNote(application.id, { interviewRoundId: interview.id, noteType: "interview", content });
    return { text: translate("复盘已保存到这一轮面试") };
  });

  const finishReminder = (reminder: Reminder) => run(reminder.id, async () => {
    await saveReminder(reminder, { status: "dismissed" });
    return { text: translate("提醒已完成"), undo: () => saveReminder(reminder, {}) };
  });

  const snooze = (reminder: Reminder, until: number, label: string) => run(reminder.id, async () => {
    await saveReminder(reminder, { status: "scheduled", remindAt: new Date(until).toISOString(), deliveredAt: null });
    return { text: translateFormat("下次提醒：{time}", { time: label }), undo: () => saveReminder(reminder, {}) };
  });

  const markFollowedUp = (application: ApplicationRecord) => run(application.id, async () => {
    const id = await saveNote(application.id, { interviewRoundId: null, noteType: "follow_up", content: translate("已跟进") });
    return {
      text: translateFormat("已记下跟进：{job}", { job: jobName(application) }),
      undo: async () => { await desktopApi.notes.executeProposal((await desktopApi.notes.prepareDelete(id)).id); },
    };
  });

  const giveUp = (applications: readonly ApplicationRecord[]) => run(applications[0]?.id ?? "", async () => {
    for (const item of applications) await transition(item.id, "no_response");
    return {
      text: applications.length === 1
        ? translateFormat("已标为无回应：{job}", { job: jobName(applications[0]!) })
        : translateFormat("已把 {count} 个投递标为无回应", { count: applications.length }),
      undo: async () => { for (const item of applications) await transition(item.id, item.status, true); },
    };
  });

  const mute = (interview: InterviewRound, muted: boolean) => run(interview.id, async () => {
    await desktopApi.tracker.muteInterview({ interviewId: interview.id, muted });
    return { text: translate(muted ? "这场面试不再提醒" : "会在面试前 1 天和 1 小时提醒") };
  });

  /** Opens a link or copies a number; nothing is saved. */
  async function use(work: () => Promise<unknown>, fallback: string): Promise<void> {
    error.value = undefined;
    try { await work(); } catch (cause: unknown) { error.value = ipcErrorText(cause, fallback); }
  }

  async function undo(): Promise<void> {
    const last = done.value;
    if (last?.undo) await run("undo", async () => { await last.undo!(); return { text: translate("已撤销") }; });
  }

  return {
    busyId: shallowReadonly(busyId), done: shallowReadonly(done), error: shallowReadonly(error),
    dismiss: () => { done.value = undefined; error.value = undefined; },
    finishInterview, finishReminder, giveUp, markFollowedUp, mute, snooze, undo, use, writeReview,
  };
}

const OUTCOME_TEXT: Record<InterviewOutcome, string> = {
  advanced: "已进入下一轮：{job}。收到时间后粘贴通知就能记上",
  rejected: "已记为没通过：{job}",
  waiting: "已记下：{job} 还在等结果",
};

/** Some versions of the flow need the step between 已投递 and 面试中. */
async function moveTo(application: ApplicationRecord, target: ApplicationStatus): Promise<void> {
  if (application.status === target) return;
  if (!canTransitionApplication(application.status, target)) await transition(application.id, "screening");
  await transition(application.id, target);
}

async function transition(applicationId: string, toStatus: ApplicationStatus, correction = false): Promise<void> {
  const proposal = await desktopApi.applications.prepareTransition({
    applicationId, transition: { toStatus, reason: null, ...(correction ? { correction: true } : {}) },
  });
  await desktopApi.applications.executeProposal(proposal.id);
}

async function saveInterview(interview: InterviewRound, status: InterviewRound["status"]): Promise<void> {
  const { roundNumber, interviewType, scheduledAt, timezone, durationMinutes, locationOrLink, interviewer } = interview;
  const proposal = await desktopApi.interviews.prepareUpdate({ id: interview.id, value: {
    roundNumber, interviewType, scheduledAt, timezone, durationMinutes, locationOrLink, interviewer, status,
  } });
  await desktopApi.interviews.executeProposal(proposal.id);
}

async function saveReminder(
  { interviewRoundId, title, remindAt, status, deliveredAt, id }: Reminder,
  change: Partial<Pick<Reminder, "status" | "remindAt" | "deliveredAt">>,
): Promise<void> {
  const value = { interviewRoundId, title, remindAt, status, deliveredAt, ...change };
  await desktopApi.reminders.executeProposal((await desktopApi.reminders.prepareUpdate({ id, value })).id);
}

async function saveNote(
  applicationId: string, value: Parameters<typeof desktopApi.notes.prepareCreate>[0]["value"],
): Promise<string> {
  const proposal = await desktopApi.notes.prepareCreate({ applicationId, value });
  return (await desktopApi.notes.executeProposal(proposal.id)).id;
}
