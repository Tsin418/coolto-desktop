import { decodeWith } from "../../net/html-charset.js";
import type { MailTextLanguage } from "../calendar-invite.js";
import { parseEmlPart, splitHeaders, transferDecoded, type EmlPart } from "../eml-message.js";
import { zonedHeaderTime } from "../gmail-message.js";
import { readGmailBody, readGmailHeaders } from "../gmail-mime-body.js";
import type { InboxIncrementalAdapter, InboxIncrementalPage, InboxMessagePayloadV1 } from "../inbox-signal-types.js";
import { mailSender, mailSubject } from "../mail-text.js";
import { fetchHeaders, fetchStart, fetchStructure, SEARCH_ALL, searchFrom, searchSince } from "./imap-commands.js";
import { ImapError } from "./imap-error.js";
import { ImapSession, type ImapItems, type ImapOptions } from "./imap-session.js";
import { calendarPart } from "./imap-structure.js";
import { visibleSender, visibleSubject, visibleText } from "./visible-text.js";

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

interface Position {
  validity: string; uid: number; more: boolean;
  /** Up to this mail headers are asked for one mail at a time: together they were too large. */
  single?: number | undefined;
}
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
      let single = saved?.validity === validity ? saved.single ?? 0 : 0;
      const since = started - FIRST_DAYS * DAY;
      const uids = await newMails(session, known, since);
      const messages: InboxMessagePayloadV1[] = [];
      let last = known;
      const page = (more: boolean): InboxIncrementalPage =>
        ({ messages, cursor: JSON.stringify({ validity, uid: last, more, ...single > last ? { single } : {} }) });
      const wanted = uids.slice(0, input.maxResults);
      try {
        for (let at = 0, size = 0; at < wanted.length; at += size) {
          size = wanted[at]! <= single ? 1 : HEADERS_AT_ONCE;
          const batch = wanted.slice(at, at + size);
          const found = await heads(session, batch).catch((cause: unknown) => {
            if (cause instanceof ImapError && cause.problem === "too_large") return null;
            throw cause;
          });
          if (!found) {
            // Anybody can send headers of megabytes. That mail is looked for, and passed over.
            if (batch.length === 1) last = batch[0]!; else single = batch.at(-1)!;
            return page(true);
          }
          for (const head of found) {
            if (now() - started > PAGE_TIME) return page(true);
            const wants = Date.parse(head.receivedAt) >= since && (input.wants?.(head) ?? true);
            const body = wants ? await this.#body(session, head) : null;
            if (body) messages.push(payload({ connection, validity, head }, body.text));
            last = head.uid;
            if (body?.broken) return page(true);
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

  /** The text of a mail. `broken` when the rest of it cannot be read, now or later: what there is has to do. */
  async #body(session: ImapSession, { uid, size }: Head): Promise<{ text: string; broken: boolean }> {
    let mail: EmlPart | undefined;
    const text = (invitations: string[]): string => mail ? readGmailBody(mail, invitations, this.options.text()) : "";
    try {
      const found = await session.fetch(fetchStart(uid, START_BYTES), { bytes: START_BYTES * 2, responses: 200 });
      mail = parseEmlPart(pieceOf(found, uid)?.toString("latin1") ?? "");
      return { text: text(size > START_BYTES ? await calendars(session, uid) : []), broken: false };
    } catch (cause) {
      if (!(cause instanceof ImapError)) return { text: "", broken: true };
      if (!["too_large", "unexpected"].includes(cause.problem)) throw cause;
      return { text: text([]), broken: true };
    }
  }
}

/** An invitation behind large attachments is fetched on its own. */
async function calendars(session: ImapSession, uid: number): Promise<string[]> {
  const structure = (await session.fetch(fetchStructure(uid))).find((item) => item.has("BODYSTRUCTURE") && uidOf(item) === uid);
  const part = calendarPart(structure?.get("BODYSTRUCTURE"));
  if (!part) return [];
  const found = pieceOf(await session.fetch(fetchStart(uid, CALENDAR_BYTES, part.path), { bytes: CALENDAR_BYTES * 2, responses: 200 }), uid);
  return found ? [decodeWith(part.charset, transferDecoded(found.toString("latin1"), part.encoding))] : [];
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
  const found = new Map((await session.fetch(fetchHeaders(uids))).flatMap((mail) => {
    const piece = bodyBytes(mail);
    return piece && asked.has(uidOf(mail)) ? [[uidOf(mail), readHead(mail, piece)] as const] : [];
  }));
  return [...found.values()].sort((left, right) => left.uid - right.uid);
}

function readHead(mail: ImapItems, piece: Buffer): Head {
  const headers = readGmailHeaders(splitHeaders(piece.toString("latin1")).headers);
  const date = headers.date;
  const received = String(mail.get("INTERNALDATE") ?? "").trim().replace(/^(\d{1,2})-([a-z]{3})-(\d{4})/iu, "$1 $2 $3");
  return {
    uid: uidOf(mail), size: Number(mail.get("RFC822.SIZE") ?? 0),
    sender: mailSender(visibleSender(headers.from ?? "")), subject: mailSubject(visibleSubject(headers.subject ?? "")),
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
    ...head.sentDate ? { sentDate: head.sentDate } : {}, bodyText: visibleText(bodyText),
  };
}

/** The piece of this mail that was asked for. Between the answers a server may also tell of a flag that changed. */
function pieceOf(mails: readonly ImapItems[], uid: number): Buffer | undefined {
  return mails.filter((mail) => uidOf(mail) === uid).map(bodyBytes).find((piece) => piece !== undefined);
}

/** A short piece may come as text; undefined when the answer has none. */
function bodyBytes(mail: ImapItems): Buffer | undefined {
  const found = [...mail].find(([name]) => name.startsWith("BODY["));
  if (!found) return undefined;
  return Buffer.isBuffer(found[1]) ? found[1] : Buffer.from(typeof found[1] === "string" ? found[1] : "", "latin1");
}

function uidOf(mail: ImapItems): number {
  return Number(mail.get("UID"));
}

function position(cursor: string): Position | null {
  try {
    const value = JSON.parse(cursor) as Partial<Position>;
    return typeof value.validity === "string" && Number.isSafeInteger(value.uid) && value.uid! >= 0
      ? { validity: value.validity, uid: value.uid!, more: value.more === true,
        single: Number.isSafeInteger(value.single) ? value.single : undefined } : null;
  } catch { return null; }
}
