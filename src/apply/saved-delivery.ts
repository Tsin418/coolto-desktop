import type { DeliveryCorrections, PostingDelivery } from "./apply-types.js";
import { emailsInPosting } from "./posting-delivery.js";

const MAX_RULE = 200;

/** What is stored with a job, or nothing when it is not such a record. A field that is not there was not corrected. */
export function savedDelivery(value: unknown): DeliveryCorrections | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const read = (key: keyof PostingDelivery, maximum: number): DeliveryCorrections => {
    const item = record[key];
    if (item === undefined) return {};
    const text = typeof item === "string" && item.trim() && item.length <= maximum ? item.trim() : null;
    return { [key]: key === "deadline" && text && !isDay(text) ? null : text };
  };
  return {
    ...read("email", 254), ...read("mailSubject", MAX_RULE), ...read("attachmentName", MAX_RULE), ...read("deadline", 10),
  };
}

/** The fields of the form that say something else than the posting. */
export function deliveryCorrections(form: PostingDelivery, posting: PostingDelivery): DeliveryCorrections {
  return Object.fromEntries(Object.entries(form)
    .filter(([key, value]) => value !== posting[key as keyof PostingDelivery])) as DeliveryCorrections;
}

/** Checks what the user typed; the message names the field in the words of the panel. */
export function checkedDelivery(value: PostingDelivery, rawText: string): PostingDelivery {
  const line = (item: string | null) => item?.replace(/\s+/gu, " ").trim() || null;
  const [email, mailSubject, attachmentName, deadline] =
    [line(value.email), line(value.mailSubject), line(value.attachmentName), line(value.deadline)];
  if (email && !emailsInPosting(rawText).some((item) => item.toLowerCase() === email.toLowerCase())) {
    throw new Error("收件邮箱只能选岗位描述里写着的。要改邮箱，请先编辑岗位描述");
  }
  if ([mailSubject, attachmentName].some((item) => (item?.length ?? 0) > MAX_RULE)) {
    throw new Error("标题和附件名的要求不能超过 200 个字符");
  }
  if (deadline && !isDay(deadline)) throw new Error("截止日期无效");
  return { email, mailSubject, attachmentName, deadline };
}

function isDay(value: string): boolean {
  const time = Date.parse(`${value}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/u.test(value) && Number.isFinite(time) && new Date(time).toISOString().startsWith(value);
}
