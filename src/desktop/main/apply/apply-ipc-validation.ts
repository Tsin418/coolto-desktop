import { savedDelivery } from "../../../apply/saved-delivery.js";
import { isApplyWay, type ApplyMessage, type ApplyReferral, type ApplyResumeChoice, type ApplyWay, type PostingDelivery } from "../../../apply/apply-types.js";
import { MAX_BODY, MAX_SUBJECT, savedChoice, savedMessage, savedReferral } from "../../../apply/saved-apply-draft.js";
import type { ApplyWriteInput } from "../../shared/types/apply.js";

const MAX_WISH = 500;
const DELIVERY_FIELDS = ["email", "mailSubject", "attachmentName", "deadline"] as const;

export function parseId(value: unknown): string {
  if (typeof value !== "string" || !/^[\w:.-]{1,100}$/u.test(value)) throw new Error("请求无效");
  return value;
}

export function parseMessage(value: unknown): { jdId: string; way: ApplyWay; message: Omit<ApplyMessage, "updatedAt"> | null } {
  const record = object(value, ["jdId", "way", "message"]);
  const jdId = parseId(record.jdId);
  if (record.message === null) return { jdId, way: way(record.way), message: null };
  const given = object(record.message, ["subject", "body", "by", "sources", "doubts"]);
  if (String(given.subject).length > MAX_SUBJECT) throw new Error("邮件标题太长");
  if (String(given.body).length > MAX_BODY) throw new Error("内容太长，不能超过 10000 个字符");
  const message = savedMessage(given);
  if (!message) throw new Error("内容无效");
  const { updatedAt: _updatedAt, ...rest } = message;
  return { jdId, way: way(record.way), message: rest };
}

export function parseChoice(value: unknown): { jdId: string; choice: { way?: ApplyWay; resume?: ApplyResumeChoice; referral?: ApplyReferral } } {
  const record = object(value, ["jdId", "way", "resume", "referral"]);
  return {
    jdId: parseId(record.jdId),
    choice: {
      ...(record.way === undefined ? {} : { way: way(record.way) }),
      ...(record.resume === undefined ? {} : { resume: resume(record.resume) }),
      ...(record.referral === undefined ? {} : { referral: referral(record.referral) }),
    },
  };
}

export function parseLink(value: unknown): { jdId: string; link: string } {
  const record = object(value, ["jdId", "link"]);
  if (typeof record.link !== "string" || record.link.length > 4096) throw new Error("岗位链接不能超过 4096 个字符");
  return { jdId: parseId(record.jdId), link: record.link };
}

export function parseDelivery(value: unknown): { jdId: string; delivery: PostingDelivery } {
  const record = object(value, ["jdId", "delivery"]);
  const given = object(record.delivery, DELIVERY_FIELDS);
  for (const field of DELIVERY_FIELDS) {
    const item = given[field];
    if (item !== null && (typeof item !== "string" || item.length > 1_000)) throw new Error("投递要求无效");
  }
  // Every field was checked to be there.
  const delivery = savedDelivery(given) as PostingDelivery;
  if (given.deadline && !delivery.deadline) throw new Error("截止日期无效");
  if (given.mailSubject && !delivery.mailSubject || given.attachmentName && !delivery.attachmentName) {
    throw new Error("标题和附件名的要求不能超过 200 个字符");
  }
  return { jdId: parseId(record.jdId), delivery };
}

export function parseWrite(value: unknown): ApplyWriteInput {
  const record = object(value, ["requestId", "jdId", "way", "resume", "wish", "current"]);
  const wish = text(record.wish ?? "", MAX_WISH, "要求太长，请缩短到 500 个字符以内");
  const current = text(record.current ?? "", MAX_BODY, "内容太长，不能超过 10000 个字符");
  return {
    requestId: parseId(record.requestId), jdId: parseId(record.jdId), way: way(record.way),
    resume: record.resume === null ? null : resume(record.resume),
    ...(wish.trim() ? { wish } : {}), ...(current.trim() ? { current } : {}),
  };
}

export function parseExport(value: unknown): { jdId: string; resume: ApplyResumeChoice; name: string } {
  const record = object(value, ["jdId", "resume", "name"]);
  return {
    jdId: parseId(record.jdId), resume: resume(record.resume), name: text(record.name, 300, "文件名太长"),
  };
}

export function parseMail(value: unknown): { jdId: string; to: string | null; subject: string; body: string } {
  const record = object(value, ["jdId", "to", "subject", "body"]);
  return {
    jdId: parseId(record.jdId), to: record.to === null ? null : text(record.to, 254, "收件邮箱无效"),
    subject: text(record.subject, MAX_SUBJECT, "邮件标题太长").replace(/\s+/gu, " "),
    body: text(record.body, MAX_BODY, "内容太长，不能超过 10000 个字符"),
  };
}

/**
 * A reply goes to whoever the user names, so only one plain address passes: nothing a mail program
 * could read as more recipients, fields or files.
 */
export function parseReplyMail(value: unknown): { to: string; subject: string; body: string } {
  const record = object(value, ["to", "subject", "body"]);
  const to = record.to === null ? "" : text(record.to, 254, "收件邮箱无效").trim();
  if (to && !/^[A-Za-z0-9._+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/u.test(to)) throw new Error("收件邮箱无效");
  return {
    to, subject: text(record.subject, MAX_SUBJECT, "邮件标题太长").replace(/\s+/gu, " "),
    body: text(record.body, MAX_BODY, "内容太长，不能超过 10000 个字符"),
  };
}

function way(value: unknown): ApplyWay {
  if (!isApplyWay(value)) throw new Error("投递方式无效");
  return value;
}

function resume(value: unknown): ApplyResumeChoice {
  const choice = savedChoice(value);
  if (!choice) throw new Error("请先选一份简历");
  return choice;
}

function referral(value: unknown): ApplyReferral {
  const found = savedReferral(value);
  if (!found) throw new Error("内推人和内推码都不能超过 240 个字符");
  return found;
}

function text(value: unknown, maximum: number, message: string): string {
  if (typeof value !== "string" || value.length > maximum) throw new Error(message);
  return value;
}

function object(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).some((key) => !keys.includes(key))) throw new Error("请求无效");
  return value as Record<string, unknown>;
}
