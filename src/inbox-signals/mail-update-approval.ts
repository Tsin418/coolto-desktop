import type { ApprovalDraft, ApprovalPreview } from "../approvals/types.js";
import { interviewFields } from "./inbox-action-approval.js";
import { ownTimeFields } from "./mail-own-time.js";
import { MAIL_UPDATE_NOTES } from "./mail-update-notes.js";
import type { MailUpdateView, NoticeSource } from "./mail-update-types.js";

export const MAIL_TRACKER_UPDATE_ACTION = "mail.tracker_update";

const TITLES: Record<NoticeSource, string> = {
  mail: "根据邮件更新「投递与面试」",
  message: "根据通知更新「投递与面试」",
  user: "按你说的更新「投递与面试」",
};
const TIME_LABELS: Record<NoticeSource, string> = {
  mail: "邮件中的时间", message: "原文中的时间", user: "你说的时间",
};
const QUOTE_LABELS: Record<NoticeSource, string> = { mail: "邮件原文", message: "通知原文", user: "你说的话" };

export function createMailUpdateApprovalDraft(view: MailUpdateView): ApprovalDraft {
  return {
    actionType: MAIL_TRACKER_UPDATE_ACTION,
    scopeKey: `mail-tracker:${view.applicationId ?? `${view.companyName} ${view.roleName}`}`,
    risk: "external",
    title: view.applicationId ? TITLES[view.source] : "添加投递并记录进展",
    description: view.applicationId
      ? "请对照原文核对岗位、状态和时间。确认后只更新这台电脑上的投递记录。"
      : "「投递与面试」里还没有这个岗位。确认后先添加一条投递，岗位描述可以以后再补。",
    preview: mailUpdatePreview(view),
  };
}

/** The facts of one update, on the card in the chat and in the notice dialog alike. */
export function mailUpdatePreview(view: MailUpdateView): ApprovalPreview {
  const status = view.clearPendingConfirmation ? "确认已投递，清除待核验标记"
    : view.statusPath.length > 0 ? [view.currentStatus, ...view.statusPath].join(" → ")
      : view.applicationId ? "" : view.currentStatus;
  return {
    summary: [
      { label: view.applicationId ? "岗位" : "新的投递", value: `${view.companyName} · ${view.roleName}` },
      ...status ? [{ label: "投递状态", value: status }] : [],
      ...view.finished ? [{ label: "已完成的轮次", value: String(view.finished.roundNumber) }] : [],
      ...view.interview?.timeQuote ? [{ label: TIME_LABELS[view.source], value: view.interview.timeQuote }] : [],
      ...view.interview ? interviewFields(view.interview).filter(({ value }) => value !== "—") : [],
      // The card in the chat and the dialog for a pasted notice show the same lines.
      ...ownTimeFields(view, view.deviceZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone),
      ...view.clashes.length > 0 ? [{ label: "时间相近的面试", value: view.clashes.join("\n") }] : [],
      ...view.deadline ? [
        { label: "待办", value: view.deadline.title },
        { label: "截止时间", value: view.deadline.dueText },
        { label: "提醒时间", value: view.deadline.remindText },
      ] : [],
      ...view.booked?.length ? [{ label: "一并完成的待办", value: view.booked.map((item) => item.title).join("\n") }] : [],
      ...view.booking ? [
        { label: "待办", value: view.booking.title },
        { label: "链接", value: view.booking.link },
        ...view.booking.dueText ? [{ label: "截止时间", value: view.booking.dueText }] : [],
        { label: "提醒时间", value: view.booking.remindText },
      ] : [],
      {
        label: QUOTE_LABELS[view.source],
        value: view.evidenceQuotes.map((quote) => `“${quote}”`).join(" "),
      },
    ],
    ...view.notes.length > 0 ? { warnings: view.notes.map((note) => MAIL_UPDATE_NOTES[note]) } : {},
  };
}
