import type { ApprovalDraft, ApprovalPreview } from "../approvals/types.js";
import type { BrowserFieldWriteRecord } from "../browser/types.js";
import type { SubmissionIntentV1 } from "./submission-types.js";

export const SUBMISSION_CONFIRM_ACTION = "browser.submission_confirm";

type FilledValue = Pick<BrowserFieldWriteRecord, "label" | "valueAfter">;
const MAX_SHOWN_FIELDS = 60;
const MAX_SHOWN_VALUE = 200;

export function createSubmissionApprovalDraft(
  intent: SubmissionIntentV1, filled: readonly FilledValue[] = [],
): ApprovalDraft {
  if (intent.submitBy === "user") return userSubmitsDraft(intent, filled);
  return {
    actionType: SUBMISSION_CONFIRM_ACTION,
    scopeKey: `submission:${intent.id}`,
    risk: "external",
    title: "确认提交这份岗位申请",
    description: "这是本次岗位的最终提交确认；接受后 Agent 才能点击当前页面的提交按钮。",
    preview: {
      summary: [
        ...submissionSummary(intent),
        { label: "简历版本", value: "已冻结当前确认版本" },
      ],
      ...filledItems(filled),
      warnings: [
        filledNote(filled),
        "确认只对这个岗位、这份简历和当前标签页有效；15 分钟内没有提交，需要重新确认。",
        "拒绝不会点击提交，也不会创建投递记录。",
      ],
    },
  };
}
/** Sites where the host never clicks submit: the card hands the page over, honestly. */
function userSubmitsDraft(intent: SubmissionIntentV1, filled: readonly FilledValue[]): ApprovalDraft {
  return {
    actionType: SUBMISSION_CONFIRM_ACTION,
    scopeKey: `submission:${intent.id}`,
    risk: "external",
    title: "申请已准备好，请你来提交",
    description: "这个网站的提交按钮由你自己点。接受后，请在浏览器里核对内容再点提交。",
    preview: {
      summary: [
        ...submissionSummary(intent),
        { label: "简历版本", value: "已冻结当前确认版本" },
      ],
      ...filledItems(filled),
      warnings: [
        filledNote(filled),
        "接受后，这次投递会列在「Agent 任务」页顶部，提交完请在那里选择「已投递」或「标记为未投递」。",
        "拒绝不会创建投递记录。",
      ],
    },
  };
}
/** What the Agent wrote on the page, as the page has it: labels are page text and only shown. */
function filledItems(filled: readonly FilledValue[]): Pick<ApprovalPreview, "items"> {
  if (filled.length === 0) return {};
  return { items: [{
    title: "Agent 填写的内容",
    fields: filled.slice(0, MAX_SHOWN_FIELDS).map(({ label, valueAfter }) => ({
      label: shorten(label, 80) || "未命名的字段", value: shorten(valueAfter, MAX_SHOWN_VALUE) || "空",
    })),
  }] };
}
function filledNote(filled: readonly FilledValue[]): string {
  if (filled.length === 0) return "这次没有 Agent 填写的记录，请在浏览器里核对整张表。";
  return filled.length > MAX_SHOWN_FIELDS
    ? "字段较多，这里只列出一部分，其余请在浏览器里核对。"
    : "这里只列出 Agent 填写的内容；你自己填的部分请在浏览器里核对。";
}
function shorten(value: string, max: number): string {
  const text = value.replace(/\s+/gu, " ").trim();
  return text.length > max ? `${text.slice(0, max)}…` : text;
}
/** What the user needs to recognise the submission a receipt stands for. */
export type SubmissionCardDetails = Pick<
  SubmissionIntentV1, "company" | "role" | "resumeTitle" | "targetUrl"
>;

export function createSubmissionReceiptConfirmationDraft(
  receiptId: string,
  submission?: SubmissionCardDetails,
): ApprovalDraft {
  return {
    actionType: SUBMISSION_CONFIRM_ACTION,
    scopeKey: `submission-receipt:${receiptId}`,
    risk: "write",
    title: "确认待核验投递已发生",
    description:
      "请先在网站上确认提交结果，再接受。接受后只会创建一条投递记录，不会再次点击提交。",
    preview: {
      summary: submission
        ? submissionSummary(submission)
        : [{ label: "SubmissionReceipt", value: receiptId }],
      warnings: [
        "这只确认既有本地投递回执，不会重新访问或提交招聘网站。",
        "拒绝不会创建投递记录。",
      ],
    },
  };
}

function submissionSummary(value: SubmissionCardDetails): Array<{ label: string; value: string }> {
  return [
    { label: "公司", value: value.company },
    { label: "岗位", value: value.role },
    { label: "简历", value: value.resumeTitle },
    { label: "目标页面", value: safeOrigin(value.targetUrl) },
  ];
}

function safeOrigin(value: string): string {
  try { return new URL(value).origin; } catch { return "无效地址"; }
}
