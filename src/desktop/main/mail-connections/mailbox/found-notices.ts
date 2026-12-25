import {
  mailKey, newsKeys, noticeText, readMailNotice, replaces, type MailNotice, type NoticeClock,
} from "../../../../inbox-signals/mailbox/mailbox-notice.js";
import { senderAddress } from "../../../../inbox-signals/imap/visible-text.js";
import type { InboxMessagePayloadV1 } from "../../../../inbox-signals/inbox-signal-types.js";
import type { FoundNoticeView } from "../../../shared/types/mailboxes.js";
import type { NoticeCheckView } from "../../../shared/types/notices.js";
import type { SavedMailboxes, SavedNotice } from "./mailbox-state.js";

/** The tracker has it already, or never had what the mail takes back. */
const NOTHING_TO_SAVE = /不需要再次创建|不需要更新|没有需要更新的内容|不需要取消/u;
const OVER = /^这条投递已结束/u;
const HAS_OFFER = /^这条投递已经拿到 Offer/u;

/** How a found mail looks next to what is saved now; null when there is nothing left to do about it. */
export async function presentNotice(
  notice: SavedNotice, clock: NoticeClock, check: (text: string) => Promise<NoticeCheckView>,
): Promise<FoundNoticeView | null> {
  const read = readMailNotice(notice.text, clock);
  if (!read) return null;
  const view = await check(notice.text);
  if (view.recognized && view.known) return null;
  const problem = view.recognized ? view.problem ?? "" : "";
  const target = view.recognized ? view.target : null;
  if (read.kind === "canceled") {
    // Of an interview nobody recorded, the user only has to know when it stood in this list.
    if (!notice.replaces && (NOTHING_TO_SAVE.test(problem) || target && !("applicationId" in target))) return null;
  } else if (NOTHING_TO_SAVE.test(problem) || read.kind === "rejected" && OVER.test(problem) || read.kind === "offer" && HAS_OFFER.test(problem)) return null;
  const saved = target && "applicationId" in target && view.recognized
    ? view.applications.find((item) => item.id === target.applicationId) : undefined;
  return {
    id: notice.id, subject: notice.subject, sender: notice.sender ?? "", receivedAt: notice.receivedAt,
    kind: read.kind, at: read.at, due: read.due, unclear: read.unclear || !view.recognized,
    companyName: saved?.companyName ?? read.companyName, roleName: saved?.roleName ?? read.roleName,
  };
}

/** Puts a mail among the found ones when it tells something new. Returns what was added. */
export function addNotice(state: SavedMailboxes, mail: InboxMessagePayloadV1, input: {
  companies: readonly string[]; clock: NoticeClock; id: string;
}): SavedNotice | null {
  const { clock } = input;
  const key = mailKey(mail);
  if ([...state.settled, ...state.found.map((item) => ({ key: item.mail }))].some((item) => item.key === key)) return null;
  const text = noticeText(mail, input.companies, clock);
  const read = text === null ? null : readMailNotice(text, clock);
  if (text === null || !read) return null;
  const news = newsKeys(read);
  // An interview can be moved back, or arranged again after it was called off. Then what was dealt with
  // before this mail came says nothing about it; the tracker is asked whether it has it.
  if (news && (state.settled.some((item) => news.same.includes(item.key) && mail.receivedAt <= item.at) ||
      state.found.some((item) => keysOf(item).some((own) => news.same.includes(own))))) return null;
  const outdated = outdatedBy(state, read, mail.receivedAt, clock);
  settle(state, outdated, Date.parse(mail.receivedAt));
  const notice = {
    id: input.id, mailboxId: mail.connectionId, mail: key, news: news?.own.join(" ") ?? null, sender: senderAddress(mail.sender),
    subject: mail.subject.slice(0, 300), text,
    receivedAt: mail.receivedAt, ...outdated.length > 0 ? { replaces: true } : {},
  };
  state.found.push(notice);
  return notice;
}

/** Takes notices off the list for good: the same mail or the same news does not come back. */
export function settle(state: SavedMailboxes, notices: readonly SavedNotice[], now: number): void {
  const at = new Date(now).toISOString();
  for (const notice of notices) {
    state.found = state.found.filter((item) => item.id !== notice.id);
    state.settled.push(...[notice.mail, ...keysOf(notice)].map((key) => ({ key, mailboxId: notice.mailboxId, at })));
  }
}

/** What was taken off the list in this run, so that it can be put back when its save is taken back. */
export class DealtNotices {
  readonly #notices = new Map<string, SavedNotice>();

  public settle(state: SavedMailboxes, notices: readonly SavedNotice[], now: number): void {
    for (const notice of notices) this.#notices.set(notice.id, notice);
    settle(state, notices, now);
  }

  public restore(state: SavedMailboxes, id: string): boolean {
    const notice = this.#notices.get(id);
    if (!notice || !state.mailboxes.some((item) => item.id === notice.mailboxId)) return false;
    this.#notices.delete(id);
    const keys = new Set([notice.mail, ...keysOf(notice)]);
    state.settled = state.settled.filter((item) => item.mailboxId !== notice.mailboxId || !keys.has(item.key));
    state.found = [...state.found.filter((item) => item.id !== id), notice];
    return true;
  }
}

function keysOf({ news }: Pick<SavedNotice, "news">): string[] { return news?.split(" ") ?? []; }

/** The one earlier interview a change or a cancellation is about. With several, the user has to say. */
function outdatedBy(state: SavedMailboxes, later: MailNotice, receivedAt: string, clock: NoticeClock): SavedNotice[] {
  const earlier = state.found.filter((item) => {
    const read = item.receivedAt < receivedAt ? readMailNotice(item.text, clock) : null;
    return read && replaces(later, read, clock);
  });
  return earlier.length === 1 ? earlier : [];
}
