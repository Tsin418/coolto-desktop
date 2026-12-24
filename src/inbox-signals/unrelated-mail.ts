import type { InboxMessagePayloadV1 } from "./inbox-signal-types.js";
import { namesCompany } from "./mail-company.js";
import { looksLikeBulkMail } from "./mail-security.js";

/** Any of these can be about an application, whoever sends it. */
const JOB = /面试|笔试|测评|初试|复试|录用|录取|应聘|投递|申请|简历|候选人|入职|招聘|岗位|职位|\b(?:interview|assessment|offer|appli(?:cation|cant|ed)|candidate|recruit\w*|hir(?:e|ing)|position|role|resume|cv|career|job)s?\b/iu;
/** The subject of a list of openings; it carries the words above without being about an application. */
const OPENINGS = /(?:职位|岗位|工作)(?:推荐|订阅|速递|精选)|为[您你]推荐|\bjob alerts?\b|\b(?:\d+\+?|new|more)\s+(?:new\s+)?jobs\b|\bjobs (?:for you|you may)/iu;
const APPLICATION = /面试|笔试|测评|录用|[您你](?:的)?(?:投递|应聘|申请|简历)|\b(?:interview|assessment|offer|your application)\b/iu;

/**
 * Advertising and lists of openings that no model has to read. A mail that names a company of the
 * tracker, or could be about an application, is never one of them.
 */
export function clearlyUnrelated(
  mail: Pick<InboxMessagePayloadV1, "direction" | "sender" | "subject" | "bodyText">, companies: readonly string[],
): boolean {
  const text = `${mail.sender}\n${mail.subject}\n${mail.bodyText}`;
  if (mail.direction !== "received" || !looksLikeBulkMail(text)) return false;
  if (companies.some((name) => namesCompany([text], name))) return false;
  const words = `${mail.subject}\n${mail.bodyText}`;
  return OPENINGS.test(mail.subject) ? !APPLICATION.test(words) : !JOB.test(words);
}

export interface TrackedCompanies {
  listApplications(options: { limit: number }): Promise<{ items: { companyName: string }[] }>;
}

export async function trackedCompanies(applications: TrackedCompanies): Promise<string[]> {
  const { items } = await applications.listApplications({ limit: 200 });
  return [...new Set(items.map((item) => item.companyName))];
}
