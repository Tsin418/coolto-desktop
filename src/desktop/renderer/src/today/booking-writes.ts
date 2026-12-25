import type { ApplicationRecord, InterviewRound, Reminder } from "@desktop/types";
import { nextInterviewRound } from "../../../../inbox-signals/mail-tracker-rules.js";
import { canTransitionApplication } from "../../../../tracker/application-status.js";
import { translate } from "../i18n/locale";
import { desktopApi } from "../lib/desktop-api";
import { undoAll } from "./today-bulk-work";
import { moveTo, saveReminder, transition } from "./today-writes";
import type { TodayDone } from "./use-today-actions";

/** The interview booked on the employer's page: saved, and with it the task is done. Both can be taken back. */
export async function bookedWork(
  application: ApplicationRecord, reminder: Reminder, at: string, rounds: readonly InterviewRound[],
): Promise<TodayDone> {
  const own = rounds.filter((item) => item.applicationId === application.id);
  const proposal = await desktopApi.interviews.prepareCreate({ applicationId: application.id, value: {
    roundNumber: nextInterviewRound(own), interviewType: "other", scheduledAt: new Date(at).toISOString(),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, durationMinutes: null,
    locationOrLink: null, interviewer: null, status: "scheduled",
  } });
  const { id } = await desktopApi.interviews.executeProposal(proposal.id);
  const remove = async () => {
    await desktopApi.interviews.executeProposal((await desktopApi.interviews.prepareDelete(id)).id);
  };
  const moves = application.status === "screening" ||
    canTransitionApplication(application.status, "screening");
  const back = () => transition(application.id, application.status, "interviewing");
  try {
    if (moves) await moveTo(application, "interviewing");
    await saveReminder(reminder, { status: "dismissed" });
  } catch (cause: unknown) {
    await remove();
    if (moves) await back();
    throw cause;
  }
  return {
    text: translate("已存成面试，待办完成"),
    undo: undoAll([() => saveReminder(reminder, {}), ...moves ? [back] : [], remove]),
  };
}
