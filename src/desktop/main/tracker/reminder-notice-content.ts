/** What the system notification of a reminder says, from the records it is about. */
import type { InterviewRound, Reminder } from "../../../tracker/child-types.js";
import { deadlineNoticeText } from "../../../tracker/deadline-notice-text.js";
import { deadlineNotice } from "../../../tracker/deadline-reminders.js";
import { interviewNoticeText } from "../../../tracker/interview-notice-text.js";
import { interviewNotice } from "../../../tracker/interview-reminders.js";
import { privateNoticeText } from "../../../tracker/private-notice-text.js";
import { reminderNotificationText } from "../../../tracker/reminder-schedule.js";
import { hostLanguage } from "../host-language.js";
import { noticesHidden } from "../notice-privacy.js";
import type { LocalSyncStore } from "../sync/local-sync-store.js";

export function reminderNoticeContent(
  ledger: Pick<LocalSyncStore, "getEntity">, reminder: Reminder, missed: boolean,
): { title: string; body: string } {
  const application = ledger.getEntity("application", reminder.applicationId)?.payload;
  const deadline = deadlineNotice(reminder.id);
  const notice = interviewNotice(reminder.id);
  const interview = notice && ledger.getEntity("interview_round", notice.interviewId)?.payload;
  if (noticesHidden()) {
    const source = deadline?.kind === "due" ? ledger.getEntity("reminder", deadline.sourceId)?.payload.dueAt
      : deadline ? (application?.offer as { replyBy?: string } | undefined)?.replyBy
      : interview ? interview.scheduledAt : reminder.remindAt;
    return privateNoticeText(typeof source === "string" ? source : reminder.remindAt, hostLanguage());
  }
  if (deadline) {
    const task = deadline.kind === "due" ? ledger.getEntity("reminder", deadline.sourceId)?.payload : undefined;
    const due = task?.dueAt ?? (application?.offer as { replyBy?: string } | undefined)?.replyBy;
    if (typeof due === "string") {
      return deadlineNoticeText({
        notice: deadline, due, task: task as { title: string } | undefined, application,
        now: Date.now(), language: hostLanguage(),
      });
    }
  }
  return notice && interview
    ? interviewNoticeText({
        kind: notice.kind, interview: interview as unknown as InterviewRound, application,
        now: Date.now(), language: hostLanguage(),
      })
    : reminderNotificationText(reminder, missed, application);
}
