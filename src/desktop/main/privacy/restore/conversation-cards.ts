import { JD_SOURCE_KINDS } from "../../../../jd/source.js";
import {
  boundedText, isPlainRecord, plainList, plainRecord, recordId, timestampText, webLink, type PlainRecord,
} from "../../../../privacy/restore-data.js";
import type { ApprovalResultArtifact, JdArtifactData } from "../../../shared/types.js";

const STATUSES = ["pending", "saved", "rejected"] as const;

/** The job cards of a conversation. One the chat could not show costs its card, not the chat. */
export function restoredJdCards(value: unknown): JdArtifactData[] {
  return plainList(value).flatMap((item) => readable(() => {
    const card = plainRecord(item, "岗位卡片");
    const jdId = card.jdId === undefined ? undefined : recordId(card.jdId);
    return {
      proposalId: recordId(card.proposalId), approvalRequestId: recordId(card.approvalRequestId),
      title: boundedText(card.title, "岗位名称", 2_000),
      company: optionalText(card.company), targetRole: optionalText(card.targetRole),
      sourceKind: oneOf(card.sourceKind, JD_SOURCE_KINDS), sourceUrl: webLink(card.sourceUrl),
      requirements: requirements(card), status: oneOf(card.status, STATUSES),
      createdAt: timestampText(card.createdAt), ...(jdId ? { jdId } : {}),
    };
  }));
}

/** What became of the cards the user accepted. */
export function restoredApprovalResults(value: unknown): ApprovalResultArtifact[] {
  return plainList(value).flatMap((item) => readable(() => {
    const result = plainRecord(item, "确认结果");
    return {
      requestId: recordId(result.requestId), title: boundedText(result.title, "确认标题", 2_000),
      outcome: oneOf(result.outcome, ["done", "failed"] as const),
      text: boundedText(result.text, "确认结果", 20_000, false), createdAt: timestampText(result.createdAt),
      ...readable(() => replyTo(result.reply))[0],
    };
  }));
}

/** What the reply to a saved notice is written from; without it only that button is missing. */
function replyTo(value: unknown): Pick<ApprovalResultArtifact, "reply"> {
  const reply = plainRecord(value, "通知");
  return { reply: { applicationId: recordId(reply.applicationId), notice: boundedText(reply.notice, "通知", 20_000) } };
}

function requirements(card: PlainRecord): JdArtifactData["requirements"] {
  if (!Array.isArray(card.requirements)) throw new Error("岗位要求无效");
  return card.requirements.filter(isPlainRecord).map((item) => ({
    text: boundedText(item.text, "岗位要求", 10_000), category: boundedText(item.category, "岗位要求", 200, false),
    importance: boundedText(item.importance, "岗位要求", 40, false),
  }));
}

function readable<T>(read: () => T): T[] {
  try { return [read()]; } catch { return []; }
}

function optionalText(value: unknown): string | null {
  return value == null ? null : boundedText(value, "岗位信息", 2_000, false);
}

function oneOf<T extends string>(value: unknown, values: readonly T[]): T {
  const known = values.find((item) => item === value);
  if (!known) throw new Error("卡片内容无效");
  return known;
}
