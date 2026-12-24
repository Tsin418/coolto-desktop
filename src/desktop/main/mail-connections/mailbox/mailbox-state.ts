import type { ImapProblem } from "../../../../inbox-signals/imap/imap-error.js";
import { MAIL_SERVICES, type MailboxAccount } from "../../../../inbox-signals/mailbox/mail-services.js";
import type { MailboxState } from "../../../shared/types/mailboxes.js";

export interface SavedMailbox extends MailboxAccount {
  id: string;
  /** How far the mailbox was read. */
  cursor: string | null;
  lastCheckedAt: string | null;
  problem: ImapProblem | null;
  stopped: boolean;
}
export interface SavedNotice {
  id: string;
  mailboxId: string;
  mail: string;
  /** What it is known by when another mail tells the same; several are parted by a space. */
  news: string | null;
  /** The address it came from. */
  sender?: string;
  subject: string;
  text: string;
  receivedAt: string;
  /** It took the place of a mail the user may have seen here. */
  replaces?: boolean;
}
/** What was saved, ignored or replaced, as digests only. */
export interface SettledNews { key: string; mailboxId: string; at: string }

export interface SavedMailboxes {
  notify: boolean;
  mailboxes: SavedMailbox[];
  found: SavedNotice[];
  settled: SettledNews[];
  /** Saved mailboxes could not be opened; said until one is connected again. */
  lost?: boolean;
}

export interface MailboxStore {
  read(): Promise<unknown>;
  /** With no mailbox left, nothing stays behind. */
  write(state: SavedMailboxes): Promise<void>;
}

const MOST_FOUND = 50;
const MOST_SETTLED = 1_000;
const DAY = 86_400_000;

export const NO_MAILBOXES: SavedMailboxes = { notify: true, mailboxes: [], found: [], settled: [] };

/** What an older or newer version wrote is taken as far as it is understood. */
export function savedMailboxes(value: unknown): SavedMailboxes {
  if (!value || typeof value !== "object") return structuredClone(NO_MAILBOXES);
  if ((value as { unreadable?: unknown }).unreadable === true) return { ...structuredClone(NO_MAILBOXES), lost: true };
  const saved = value as Partial<SavedMailboxes>;
  const mailboxes = list(saved.mailboxes).filter((item): item is SavedMailbox =>
    texts(item, ["id", "service", "address", "host", "code"]))
    // The page has a name for each service; the server to ask is saved on its own.
    .map((item) => MAIL_SERVICES.some(({ id }) => id === item.service) ? item : { ...item, service: "other" as const });
  const known = new Set(mailboxes.map((item) => item.id));
  const own = <T extends { mailboxId: string }>(items: T[]): T[] => items.filter((item) => known.has(item.mailboxId));
  return {
    notify: saved.notify !== false, mailboxes,
    found: own(list(saved.found).filter((item): item is SavedNotice => texts(item, ["id", "mailboxId", "mail", "subject", "text", "receivedAt"]))),
    settled: own(list(saved.settled).filter((item): item is SettledNews => texts(item, ["key", "mailboxId", "at"]))),
  };
}

/** Keeps the file small. Mails older than what a mailbox is read back to cannot come again. */
export function trimmed(state: SavedMailboxes, now: number): SavedMailboxes {
  const since = (days: number): string => new Date(now - days * DAY).toISOString();
  return {
    ...state, found: state.found.filter((item) => item.receivedAt > since(30)).slice(-MOST_FOUND),
    settled: state.settled.filter((item) => item.at > since(120)).slice(-MOST_SETTLED),
  };
}

export function mailboxState({ mailboxes, notify, lost }: SavedMailboxes, checking: boolean): MailboxState {
  return {
    ...lost ? { lost } : {}, checking, notify, mailboxes: mailboxes.map(({ id, service, address, host, lastCheckedAt, problem, stopped }) =>
      ({ id, service, address, host, lastCheckedAt: lastCheckedAt ?? null, problem: problem ?? null, stopped: Boolean(stopped) })),
  };
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function texts(value: unknown, names: readonly string[]): boolean {
  return Boolean(value && typeof value === "object") && names.every((name) => typeof (value as Record<string, unknown>)[name] === "string");
}
