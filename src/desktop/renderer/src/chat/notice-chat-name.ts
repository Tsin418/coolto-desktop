import { companyFinder, sameCompany } from "../../../../inbox-signals/mail-company.js";
import { noticeKind, noticeSentences, type NoticeKind } from "../../../../inbox-signals/notice-kind.js";
import { noticeNames } from "../../../../inbox-signals/notice-names.js";
import { desktopApi } from "../lib/desktop-api";
import { listAllApplications } from "../tracker/use-application-tracker";
import type { RequestLabel } from "./request-label";

const DOING: Partial<Record<NoticeKind, string>> = {
  invited: "面试通知", changed: "面试改期", canceled: "面试取消", rejected: "拒信",
  offer: "录用通知", assessment: "笔试测评通知",
};

/** What the chat about a pasted or found notice is named after, or nothing when no company is told. */
export async function noticeChatLabel(notice: string): Promise<RequestLabel | undefined> {
  const company = noticeNames(notice).companyName ?? await savedCompanyIn(notice);
  // Only a name, so both readings do: an answer is told without a time, an invitation with one.
  const sentences = noticeSentences(notice);
  const kind = noticeKind(sentences, false) ?? noticeKind(sentences, true);
  return company ? { company, doing: DOING[kind!] ?? "处理通知" } : undefined;
}

/** A mail often introduces no company; one that is saved and named in it is as good. */
async function savedCompanyIn(notice: string): Promise<string | undefined> {
  let saved: Awaited<ReturnType<typeof listAllApplications>>;
  try { saved = await listAllApplications(); } catch { return undefined; }
  const names = companyFinder([notice]);
  const found = saved.filter((item) => !item.deletedAt && names(item.companyName)).map((item) => item.companyName);
  return found.length && found.every((name) => sameCompany(name, found[0]!)) ? found[0] : undefined;
}

/** The titles of the other chats; a name that cannot be compared is better than no chat. */
export async function chatTitles(): Promise<string[]> {
  try {
    return (await desktopApi.conversations.list()).map((item) => item.title);
  } catch {
    return [];
  }
}
