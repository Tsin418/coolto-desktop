import { decodeWith } from "../../net/html-charset.js";
import type { MailTextLanguage } from "../calendar-invite.js";
import { parseEmlPart, splitHeaders, transferDecoded } from "../eml-message.js";
import { zonedHeaderTime } from "../gmail-message.js";
import { readGmailBody, readGmailHeaders } from "../gmail-mime-body.js";
import type { InboxIncrementalAdapter, InboxIncrementalPage, InboxMessagePayloadV1 } from "../inbox-signal-types.js";
import { mailSender, mailSubject } from "../mail-text.js";
import { fetchHeaders, fetchStart, fetchStructure, SEARCH_ALL, searchFrom, searchSince } from "./imap-commands.js";
import { ImapError } from "./imap-error.js";
import { ImapSession, type ImapItems, type ImapOptions } from "./imap-session.js";
import { calendarPart } from "./imap-structure.js";

/** A mailbox read with an address and a code. */
export interface ImapMailbox {
  id: string;
  provider: "imap";
  host: string;
  user: string;
  code: string;
}
/** What the headers of a mail tell before anything else of it is fetched. */
export interface MailHead { sender: string; subject: string; receivedAt: string; bulk: boolean }

const DAY = 86_400_000;
const FIRST_DAYS = 14;
/** A server may ignore the date of a search and list every mail it has. */
const FIRST_MOST = 1_000;
const HEADERS_AT_ONCE = 50;
/** The text of a mail stands before its attachments. */
const START_BYTES = 256 * 1024;
const CALENDAR_BYTES = 64 * 1024;
/** No new mail is begun after this long; the rest follows with the next page. */
const PAGE_TIME = 90_000;

interface Position { validity: string; uid: number; more: boolean }
interface Head extends MailHead { uid: number; size: number; internetMessageId: string | null; sentDate: string | undefined }

export class ImapInboxAdapter implements InboxIncrementalAdapter<ImapMailbox> {
  readonly provider = "imap" as const;

  public constructor(private readonly options: ImapOptions & {
    text(): { language: MailTextLanguage; deviceZone: string };
    now?: () => number;
  }) {}

  public hasMore(cursor: string): boolean {
    return position(cursor)?.more === true;
  }

  /**
   * Up to `maxResults` mails after `cursor`, or of the last 14 days. A mail `wants` refuses by its headers is
   * passed over, and nothing more of it is fetched. What was read before a break is not lost.
   */
  public async fetch(input: {
    connection: ImapMailbox; cursor: string | null; maxResults: number; wants?: (mail: MailHead) => boolean; signal?: AbortSignal;
  }): Promise<InboxIncrementalPage> {
    const { connection } = input;
    const now = this.options.now ?? Date.now;
    const started = now();
    const session = await ImapSession.open(connection, { ...this.options, ...input.signal ? { signal: input.signal } : {} });
    try {
      const { validity, next } = await session.examine();
      const saved = input.cursor ? position(input.cursor) : null;
      const known = saved?.validity === validity ? saved.uid : 0;
      const since = started - FIRST_DAYS * DAY;
      const uids = await newMails(session, known, since);
      const messages: InboxMessagePayloadV1[] = [];
      let last = known;
      const page = (more: boolean): InboxIncrementalPage => ({ messages, cursor: JSON.stringify({ validity, uid: last, more }) });
      const wanted = uids.slice(0, input.maxResults);
      try {
        for (let at = 0; at < wanted.length; at += HEADERS_AT_ONCE) {
          const batch = wanted.slice(at, at + HEADERS_AT_ONCE);
          for (const head of await heads(session, batch)) {
            if (now() - started > PAGE_TIME) return page(true);
            const mail = { connection, validity, head };
            if (Date.parse(head.receivedAt) >= since && (input.wants?.(head) ?? true)) {
              try { messages.push(payload(mail, await this.#body(session, head))); }
              catch (cause) {
                if (!(cause instanceof ImapError) || !["too_large", "unexpected"].includes(cause.problem)) throw cause;
                // This one mail cannot be read, now or later: its subject has to do.
                messages.push(payload(mail, ""));
                last = head.uid;
                return page(true);
              }
            }
            last = head.uid;
          }
          last = batch.at(-1)!;
        }
      } catch (cause) {
        if (last === known) throw cause;
        return page(true);
      }
      if (wanted.length < uids.length) return page(true);
      last = Math.max(last, next - 1);
      return page(false);
    } finally { await session.close(); }
  }

  async #body(session: ImapSession, head: Head): Promise<string> {
    const [mail] = await session.fetch(fetchStart(head.uid, START_BYTES), { bytes: START_BYTES * 2, responses: 200 });
    const raw = mail ? bodyBytes(mail).toString("latin1") : "";
    return readGmailBody(parseEmlPart(raw), head.size > START_BYTES ? await calendars(session, head.uid) : [], this.options.text());
  }
}

/** An invitation behind large attachments is fetched on its own. */
async function calendars(session: ImapSession, uid: number): Promise<string[]> {
  const [structure] = await session.fetch(fetchStructure(uid));
  const part = calendarPart(structure?.get("BODYSTRUCTURE"));
  if (!part) return [];
  const [found] = await session.fetch(fetchStart(uid, CALENDAR_BYTES, part.path), { bytes: CALENDAR_BYTES * 2, responses: 200 });
  return found ? [decodeWith(part.charset, transferDecoded(bodyBytes(found).toString("latin1"), part.encoding))] : [];
}

async function newMails(session: ImapSession, known: number, since: number): Promise<number[]> {
  if (known === 0) return (await session.search(searchSince(since)) ?? await everything(session)).slice(-FIRST_MOST);
  // `n:*` always holds the newest mail, also when that one is older than `n`.
  const found = (await session.search(searchFrom(known + 1)) ?? await everything(session)).filter((uid) => uid > known);
  if (found.length <= FIRST_MOST / 10) return found;
  // The app was away for long: what is older than the first look goes back is of no use any more.
  const recent = new Set(await session.search(searchSince(since)) ?? found);
  return found.filter((uid) => recent.has(uid)).slice(-FIRST_MOST);
}

async function everything(session: ImapSession): Promise<number[]> {
  const found = await session.search(SEARCH_ALL);
  if (!found) throw new ImapError("unexpected");
  return found;
}

async function heads(session: ImapSession, uids: readonly number[]): Promise<Head[]> {
  const asked = new Set(uids);
  const found = new Map((await session.fetch(fetchHeaders(uids))).map(readHead)
    .filter((head) => asked.has(head.uid)).map((head) => [head.uid, head]));
  return [...found.values()].sort((left, right) => left.uid - right.uid);
}

function readHead(mail: ImapItems): Head {
  const headers = readGmailHeaders(splitHeaders(bodyBytes(mail).toString("latin1")).headers);
  const date = headers.date;
  const received = String(mail.get("INTERNALDATE") ?? "").trim().replace(/^(\d{1,2})-([a-z]{3})-(\d{4})/iu, "$1 $2 $3");
  return {
    uid: Number(mail.get("UID")), size: Number(mail.get("RFC822.SIZE") ?? 0),
    sender: mailSender(headers.from), subject: mailSubject(headers.subject),
    receivedAt: new Date(zonedHeaderTime(received) ?? (date ? zonedHeaderTime(date) : null) ?? Date.now()).toISOString(),
    bulk: Boolean(headers["list-unsubscribe"] || headers["list-id"]) || /bulk|list|junk/iu.test(headers.precedence ?? ""),
    internetMessageId: headers["message-id"]?.trim() || null, sentDate: date,
  };
}

function payload({ connection, validity, head }: { connection: ImapMailbox; validity: string; head: Head }, bodyText: string): InboxMessagePayloadV1 {
  return {
    version: 1, provider: "imap", connectionId: connection.id, direction: "received",
    sourceMessageId: `${validity}-${head.uid}`, internetMessageId: head.internetMessageId,
    sender: head.sender, subject: head.subject, receivedAt: head.receivedAt,
    ...head.sentDate ? { sentDate: head.sentDate } : {}, bodyText,
  };
}

/** The one piece of a mail a `FETCH` asked for; a short one may come as text. */
function bodyBytes(mail: ImapItems): Buffer {
  const value = [...mail].find(([name]) => name.startsWith("BODY["))?.[1];
  return Buffer.isBuffer(value) ? value : Buffer.from(typeof value === "string" ? value : "", "latin1");
}

function position(cursor: string): Position | null {
  try {
    const value = JSON.parse(cursor) as Partial<Position>;
    return typeof value.validity === "string" && Number.isSafeInteger(value.uid) && value.uid! >= 0
      ? { validity: value.validity, uid: value.uid!, more: value.more === true } : null;
  } catch { return null; }
}
