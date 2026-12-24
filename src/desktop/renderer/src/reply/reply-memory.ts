/**
 * The sender and subject of the last message saved for an application, so that a reply written later
 * still goes there. Kept in this window's storage, which "clear local data" empties.
 */
import { replySource, type ReplySource } from "../../../../reply/reply-source.js";

const KEY = "coolto-reply-sources";
const KEPT = 100;

type Stored = [applicationId: string, source: ReplySource][];

function read(): Stored {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(value) ? value as Stored : [];
  } catch { return []; }
}

export function rememberSource(applicationId: string, notice: string): void {
  const source = replySource(notice);
  if (!source.to && !source.subject && !source.noReply) return;
  const others = read().filter(([id]) => id !== applicationId);
  try { localStorage.setItem(KEY, JSON.stringify([[applicationId, source], ...others].slice(0, KEPT))); }
  catch { /* the address is typed by hand then */ }
}

export function sourceFor(applicationId: string, notice: string | undefined): ReplySource {
  const own = notice === undefined ? undefined : replySource(notice);
  if (own && (own.to || own.subject || own.noReply)) return own;
  return read().find(([id]) => id === applicationId)?.[1] ?? { to: "", subject: "", noReply: false };
}
