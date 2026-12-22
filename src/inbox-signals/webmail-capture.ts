import { canonicalHash } from "../agent-task/canonical-hash.js";
import type { JsonValue } from "../agent-task/json-types.js";
import { parseExplicitOffsetInstant } from "./explicit-offset-instant.js";
import type { InboxMessagePayloadV1, MailDirection } from "./inbox-signal-types.js";
import { mailSecurityFlags } from "./mail-security.js";
import { boundedMailText } from "./mail-text.js";

export interface WebmailCaptureInput {
  sender: string; subject: string; receivedAt: string;
  receivedAtEvidence: string; bodyText: string;
  direction: MailDirection; directionEvidence: string;
}

/** Checks the captured fields against the page text and gives the mail its identity. */
export function captureWebmailMessage(
  input: WebmailCaptureInput, url: URL, pageText: string,
): { message: InboxMessagePayloadV1; dedupeKey: string } {
  const sender = input.sender.trim();
  const subject = input.subject.trim();
  const timeEvidence = input.receivedAtEvidence.trim();
  const directionEvidence = input.directionEvidence.trim();
  const bodyText = boundedMailText(input.bodyText);
  if (![sender, subject, timeEvidence, bodyText, directionEvidence]
    .every((value) => value && pageText.includes(value))) {
    throw new Error("Webmail sender/subject/time/direction/body 必须逐字来自当前页面");
  }
  const receivedAt = parseExplicitOffsetInstant(input.receivedAt);
  // The address also carries the login session and the view the mail was opened from, and
  // the quoted evidence holds unread counters ("收件箱 (12)"): none of these name the mail.
  const identity = canonicalHash({
    origin: url.origin, messageId: webmailMessageId(url),
    sender, subject, direction: input.direction, receivedAt, bodyText,
  } as JsonValue);
  return {
    message: {
      version: 1, provider: "browser_webmail",
      connectionId: `browser:${url.origin}`, sourceMessageId: identity,
      internetMessageId: null, direction: input.direction, directionEvidence,
      sender, subject, receivedAt, bodyText,
      securityFlags: mailSecurityFlags(`${subject}\n${bodyText}`),
    },
    dedupeKey: `mail:browser_webmail:${url.origin}:${identity}`,
  };
}

/** `mailid=…` (QQ), `"id":"…"` in the fragment (163), `ItemID=…` (Outlook pop-out); never `sid`. */
const ID_FIELD = /[?&#|{,;/]\s*"?(?:mail|message|msg|item)?id"?\s*[=:]\s*"?([^"&,}|#]+)/iu;
/** `/mail/0/inbox/id/<id>` and `/mail/0/search/id/<id>` (Outlook). */
const ID_SEGMENT = /\/id\/([^/]+)/iu;
/** `#inbox/<id>` and `#search/<query>/<id>` (Gmail). */
const FRAGMENT_TAIL = /^#.*\/([\w-]{16,})$/u;

/**
 * The provider's own id for the open mail when the address shows one. It keeps apart two
 * mails that are otherwise identical, e.g. one receipt each for two applications.
 */
export function webmailMessageId(url: URL): string | null {
  const fields = decoded(`${url.search}${url.hash}`);
  return ID_FIELD.exec(fields)?.[1]
    ?? ID_SEGMENT.exec(decoded(url.pathname))?.[1]
    ?? FRAGMENT_TAIL.exec(url.hash)?.[1]
    ?? null;
}

function decoded(value: string): string {
  try { return decodeURIComponent(value); } catch { return value; }
}
