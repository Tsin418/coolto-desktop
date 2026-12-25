import type { ApplicationStatus } from "@desktop/types";
import type { TodayResult } from "../../../../tracker/today-agenda.js";
import { translate, translateFormat } from "../i18n/locale";
import { desktopApi } from "../lib/desktop-api";
import { cancelNote, type CancelReason } from "../tracker/cancel-reasons";
import { undoAll } from "./today-bulk-work";
import { jobName } from "./today-text";
import { deleteReminder, moveTo, saveInterview, saveNewReminder, saveNote, transition } from "./today-writes";
import type { TodayDone } from "./use-today-actions";

export type InterviewOutcome = "advanced" | "rejected" | "waiting";
type Ended = Pick<TodayResult, "application" | "interview">;

/** How a round went. Both or none: a status saved alone hides the row, and with it the way to try again. */
export async function outcomeWork({ application, interview }: Ended, outcome: InterviewOutcome): Promise<TodayDone> {
  const target: ApplicationStatus | undefined =
    outcome === "advanced" ? "interviewing" : outcome === "rejected" ? "rejected" : undefined;
  const moves = target !== undefined && target !== application.status;
  const moveBack = () => transition(application.id, application.status, target);
  if (moves) await moveTo(application, target);
  try {
    await saveInterview(interview, "completed");
  } catch (cause: unknown) {
    if (moves) await moveBack();
    throw cause;
  }
  return {
    text: translateFormat(OUTCOME_TEXT[outcome], { job: jobName(application) }),
    ...(outcome === "advanced" ? { next: application.id, round: interview.id, offer: application.id } : {}),
    // Taken back from the last one on: the status of the application first.
    undo: undoAll([() => saveInterview(interview, interview.status), ...moves ? [moveBack] : []]),
  };
}

const OFFER_WAIT_DAYS = 7;

/**
 * After the last round: a reminder of the user's own, so the answer is not forgotten. Its button took
 * the place of the one that took "passed" back, so `recorded` is taken back together with it.
 */
export async function awaitOfferWork(
  applicationId: string, round: string, recorded?: () => Promise<void>, now = Date.now(),
): Promise<TodayDone> {
  const id = await saveNewReminder(applicationId, {
    interviewRoundId: round, title: translate("问一下 Offer 的结果"), status: "scheduled", deliveredAt: null,
    remindAt: new Date(now + OFFER_WAIT_DAYS * 86_400_000).toISOString(),
  });
  return {
    text: translateFormat(recorded ? "已记为通过，{count} 天后提醒你问结果。撤销会一起撤回" : "{count} 天后提醒你问结果",
      { count: OFFER_WAIT_DAYS }),
    // The reminder first; a step that could not be taken back stays for the next 撤销.
    undo: undoAll([...recorded ? [recorded] : [], () => deleteReminder(id)]),
  };
}

/** An interview that did not take place: called off, with the reason written down for the round. */
export async function missedWork({ application, interview }: Ended, reason: CancelReason): Promise<TodayDone> {
  await saveInterview(interview, "canceled");
  const restore = () => saveInterview(interview, interview.status);
  let note: string;
  try {
    note = await saveNote(application.id, cancelNote(interview.id, reason));
  } catch (cause: unknown) {
    await restore();
    throw cause;
  }
  return {
    text: translate("已记下这场没面成") + `${translate("：")}${jobName(application)}`,
    undo: undoAll([async () => desktopApi.notes.executeProposal((await desktopApi.notes.prepareDelete(note)).id), restore]),
  };
}

const OUTCOME_TEXT: Record<InterviewOutcome, string> = {
  advanced: "已记为通过：{job}。下一轮时间定了就记上，或直接粘贴通知",
  rejected: "已记为没通过：{job}",
  waiting: "已记下：{job} 还在等结果",
};
