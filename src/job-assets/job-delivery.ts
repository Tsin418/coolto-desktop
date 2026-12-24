import type { JdRecord } from "../api/types.js";
import { emailsInPosting, payInPosting, readPostingDelivery } from "../apply/posting-delivery.js";
import type { PostingDelivery } from "../apply/apply-types.js";

export interface JobDeliveryView {
  salary: string | null;
  delivery: PostingDelivery;
}

const MAX_REMEMBERED = 600;
/** Lists read every job again after each change, and a posting can be long. */
const remembered = new Map<string, JobDeliveryView>();

/** How to answer this job: what the user corrected, otherwise what the posting says. */
export function jobDelivery(jd: Pick<JdRecord, "rawText" | "createdAt" | "delivery">): JobDeliveryView {
  const day = localDay(jd.createdAt);
  const key = `${day}\n${jd.rawText}`;
  let read = remembered.get(key);
  if (!read) {
    read = { salary: payInPosting(jd.rawText), delivery: readPostingDelivery(jd.rawText, day) };
    if (remembered.size >= MAX_REMEMBERED) remembered.clear();
    remembered.set(key, read);
  }
  return { salary: read.salary, delivery: jd.delivery ? corrected(jd.delivery, jd.rawText) : { ...read.delivery } };
}

/** A mail only goes to an address that stands in the posting, so one that was edited out of it is gone. */
function corrected(delivery: PostingDelivery, rawText: string): PostingDelivery {
  const email = delivery.email?.toLowerCase();
  return email && !emailsInPosting(rawText).some((item) => item.toLowerCase() === email)
    ? { ...delivery, email: null } : { ...delivery };
}

/** "12月31日" without a year counts from the day the job was saved. */
function localDay(value: string): string {
  const time = Date.parse(value);
  const date = Number.isFinite(time) ? new Date(time) : new Date();
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}
