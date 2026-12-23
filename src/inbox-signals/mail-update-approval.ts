import type { ApprovalDraft } from "../approvals/types.js";
import { interviewFields } from "./inbox-action-approval.js";
import { MAIL_UPDATE_NOTES } from "./mail-update-notes.js";
import type { MailUpdateView } from "./mail-update-types.js";

export const MAIL_TRACKER_UPDATE_ACTION = "mail.tracker_update";

export function createMailUpdateApprovalDraft(view: MailUpdateView): ApprovalDraft {
  const status = view.clearPendingConfirmation ? "确认已投递，清除待核验标记"
    : view.statusPath.length > 0 ? [view.currentStatus, ...view.statusPath].join(" → ") : "";
  return {
    actionType: MAIL_TRACKER_UPDATE_ACTION,
    scopeKey: `mail-tracker:${view.applicationId}`,
    risk: "external",
    title: "根据邮件更新投递追踪",
    description: "请对照邮件原文核对岗位、状态和时间。接受后只更新这台电脑上的投递记录，不会改动邮件。",
    preview: {
      summary: [
        { label: "岗位", value: `${view.companyName} · ${view.roleName}` },
        ...status ? [{ label: "投递状态", value: status }] : [],
        ...view.interview?.timeQuote ? [{ label: "邮件中的时间", value: view.interview.timeQuote }] : [],
        ...view.interview ? interviewFields(view.interview) : [],
        ...view.deadline ? [
          { label: "待办", value: view.deadline.title },
          { label: "截止时间", value: view.deadline.dueText },
          { label: "提醒时间", value: view.deadline.remindText },
        ] : [],
        { label: "邮件原文", value: view.evidenceQuotes.map((quote) => `“${quote}”`).join(" ") },
      ],
      ...view.notes.length > 0 ? { warnings: view.notes.map((note) => MAIL_UPDATE_NOTES[note]) } : {},
    },
  };
}
