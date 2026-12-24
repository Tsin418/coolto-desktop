import type { JdRecord } from "../api/types.js";
import { emailsInPosting, payInPosting, readPostingDelivery } from "../apply/posting-delivery.js";
import type { DeliveryCorrections, PostingDelivery } from "../apply/apply-types.js";

export interface JobDeliveryView {
  salary: string | null;
  delivery: PostingDelivery;
}

/** Above any realistic number of saved jobs: a list read in order would otherwise miss every time. */
const MAX_REMEMBERED = 3000;
/** Lists read every job again after each change, and a posting can be long. */
const remembered = new Map<string, JobDeliveryView>();

/** How to answer this job: what the user corrected, otherwise what the posting says. */
export function jobDelivery(jd: Pick<JdRecord, "rawText" | "createdAt" | "delivery"> & { title?: string }): JobDeliveryView {
  const day = localDay(jd.createdAt);
  const key = `${day}\n${jd.title ?? ""}\n${jd.rawText}`;
  let read = remembered.get(key);
  if (!read) {
    read = { salary: payInPosting(jd.rawText), delivery: readPostingDelivery(jd.rawText, day, jd.title) };
    if (remembered.size >= MAX_REMEMBERED) remembered.delete(remembered.keys().next().value!);
    remembered.set(key, read);
  }
  return { salary: read.salary, delivery: { ...read.delivery, ...stillTrue(jd.delivery ?? {}, jd.rawText) } };
}

/** A mail only goes to an address that stands in the posting, so one that was edited out of it is gone. */
function stillTrue({ email, ...rest }: DeliveryCorrections, rawText: string): DeliveryCorrections {
  if (email === undefined) return rest;
  const known = email === null || emailsInPosting(rawText).some((item) => item.toLowerCase() === email.toLowerCase());
  return known ? { ...rest, email } : rest;
}

/** "12月31日" without a year counts from the day the job was saved. */
function localDay(value: string): string {
  const time = Date.parse(value);
  const date = Number.isFinite(time) ? new Date(time) : new Date();
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}
