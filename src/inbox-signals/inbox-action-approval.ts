import type { ApprovalDraft, ApprovalPreviewField } from "../approvals/types.js";
import type { InterviewInput } from "../tracker/child-types.js";
import { isIanaTimeZone, resolveInstant, wallTimeOf } from "../tracker/zoned-instant.js";
import type {
  InboxApplicationProposalView,
  InboxInterviewProposalView,
} from "./inbox-action-types.js";
import { OWN_TIME, ownTime } from "./mail-own-time.js";
import { MAIL_UPDATE_NOTES } from "./mail-update-notes.js";

export const INBOX_APPLICATION_UPDATE_ACTION = "inbox.application_update";
export const INBOX_INTERVIEW_UPDATE_ACTION = "inbox.interview_update";

export function createInboxApplicationApprovalDraft(
  proposal: InboxApplicationProposalView,
): ApprovalDraft {
  const target = proposal.clearPendingConfirmation
    ? "确认已投递，清除待核验标记"
    : `${proposal.currentStatus} → ${proposal.targetStatus}`;
  return {
    actionType: INBOX_APPLICATION_UPDATE_ACTION,
    scopeKey: `inbox-application:${proposal.signalId}`,
    risk: "external",
    title: "确认邮件信号并更新投递进度",
    description: "邮件内容不可信；请核对来源、逐字证据、关联岗位和状态变化后再确认。",
    preview: {
      summary: [
        { label: "岗位", value: `${proposal.companyName} · ${proposal.roleName}` },
        { label: "邮件来源", value: proposal.sender },
        { label: "邮件主题", value: proposal.subject },
        { label: "判断把握", value: `${proposal.confidence}%` },
        { label: "投递状态", value: target },
      ],
      items: proposal.evidenceQuotes.map((quote, index) => ({
        title: `证据 ${index + 1}`, description: quote,
      })),
      warnings: [
        ...(proposal.notes ?? []).map((note) => MAIL_UPDATE_NOTES[note]),
        "投递状态不会自动变更；每一条邮件信号都需要你确认。",
        "确认后更新这台电脑上的投递记录；不会修改或发送邮件。",
      ],
    },
  };
}

export function createInboxInterviewApprovalDraft(
  proposal: InboxInterviewProposalView,
): ApprovalDraft {
  return {
    actionType: INBOX_INTERVIEW_UPDATE_ACTION,
    scopeKey: `inbox-interview:${proposal.signalId}`,
    risk: "external",
    title: proposal.mutation === "create" ? "确认邮件邀请并创建面试" : "确认邮件变更并更新面试",
    description: "请核对邮件来源、逐字证据、面试时间和时区后再确认。",
    preview: {
      summary: [
        { label: "岗位", value: `${proposal.companyName} · ${proposal.roleName}` },
        { label: "邮件来源", value: proposal.sender },
        { label: "邮件主题", value: proposal.subject },
        { label: "判断把握", value: `${proposal.confidence}%` },
        ...interviewFields(proposal),
        ...ownTimeLine(proposal),
      ],
      items: proposal.evidenceQuotes.map((quote, index) => ({
        title: `证据 ${index + 1}`, description: quote,
      })),
      warnings: [
        ...(proposal.notes ?? []).map((note) => MAIL_UPDATE_NOTES[note]),
        "确认后把面试安排保存到这台电脑；不会修改或发送邮件。",
      ],
    },
  };
}

function ownTimeLine({ current, next }: Pick<InboxInterviewProposalView, "current" | "next">): ApprovalPreviewField[] {
  const value = next.scheduledAt ? ownTime(next, current, Intl.DateTimeFormat().resolvedOptions().timeZone) : null;
  return value ? [{ label: OWN_TIME, value }] : [];
}

/**
 * Every field the accepted proposal writes. They come from untrusted mail text, so a meeting
 * link planted in the mail must be seen here before it lands in the Tracker. An update shows
 * the saved value too: `old → new`.
 */
export function interviewFields(
  proposal: Pick<InboxInterviewProposalView, "current" | "next">,
): ApprovalPreviewField[] {
  const next = fieldValues(proposal.next);
  const current = proposal.current ? fieldValues(proposal.current) : null;
  return Object.entries(next).map(([label, value]) => {
    const before = current?.[label] ?? value;
    return { label, value: before === value ? value : `${before} → ${value}` };
  });
}

function fieldValues(value: InterviewInput): Record<string, string> {
  return {
    "轮次": String(value.roundNumber),
    "类型": value.interviewType,
    "时间": value.scheduledAt ? wallTime(value.scheduledAt, value.timezone) : "未确认",
    "时区": value.timezone,
    "时长（分钟）": String(value.durationMinutes ?? "—"),
    "地点或链接": value.locationOrLink?.trim() || "—",
    "面试官": value.interviewer?.trim() || "—",
    "状态": value.status,
  };
}

/** The clock in the interview's own zone: a saved `02:00Z` and a mailed `10:00` can be the same time. */
function wallTime(scheduledAt: string, timezone: string): string {
  const instant = isIanaTimeZone(timezone) ? resolveInstant(scheduledAt, timezone) : Number.NaN;
  return Number.isFinite(instant)
    ? wallTimeOf(new Date(instant).toISOString(), timezone).replace("T", " ") : scheduledAt;
}
