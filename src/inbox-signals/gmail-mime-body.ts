import { calendarInviteText, parseCalendarInvites, type MailTextLanguage } from "./calendar-invite.js";
import { charsetParameter, decodeHtmlBytes, decodeWith } from "../net/html-charset.js";
import { record } from "./mail-http.js";
import { htmlToPlainText } from "./mail-html.js";
import { boundedMailText } from "./mail-text.js";

const MAX_DEPTH = 16;
const MAX_CHARS = 20_000;
/** Part of the limit kept for invitations, so that a long mail cannot push the time out. */
const MAX_INVITE_CHARS = 4_000;
/** How invitations are written out: the label language and the zone for times given in UTC. */
interface InviteTextOptions { language: MailTextLanguage; deviceZone: string }

interface BodyChunk {
  kind: "plain" | "html" | "nested";
  text: string;
}

export function readGmailHeaders(value: unknown): Record<string, string> {
  const result: Record<string, string> = {};
  for (const item of Array.isArray(value) ? value : []) {
    const header = record(item, "Gmail header");
    if (typeof header.name === "string" && typeof header.value === "string") {
      result[header.name.toLowerCase()] = header.value;
    }
  }
  return result;
}

/**
 * Body text of a Gmail `format=full` payload. Attachments are skipped at any
 * depth; multipart/alternative keeps one rendition (text/plain first); other
 * multiparts join their inline text parts in order, so a body that Apple Mail
 * split around an attachment stays whole. HTML is used only without plain text.
 * Mails forwarded as an attachment and calendar invitations follow the text.
 * `attachedCalendars` are invitations Gmail keeps outside the payload.
 */
export function readGmailBody(
  payload: Record<string, unknown>, attachedCalendars: readonly string[] = [],
  options: InviteTextOptions = {
    language: "en", deviceZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  },
): string {
  return readBody(payload, attachedCalendars, options, 0);
}

function readBody(
  payload: Record<string, unknown>, attached: readonly string[], options: InviteTextOptions, depth: number,
): string {
  const extras = mailExtras(payload, options, depth);
  const invites = [...extras.calendars, ...attached].flatMap(parseCalendarInvites);
  const seen = new Set<string>();
  const inviteText = boundedMailText(calendarInviteText(invites.filter((invite) => {
    const key = JSON.stringify([invite.start, invite.title, invite.canceled]);
    return !seen.has(key) && Boolean(seen.add(key));
  }), options.deviceZone, options.language), MAX_INVITE_CHARS);
  const text = boundedMailText(
    [readPart(payload, depth)?.text ?? "", ...extras.forwarded].filter(Boolean).join("\n\n"),
    inviteText ? MAX_CHARS - inviteText.length - 2 : MAX_CHARS,
  );
  return [text, inviteText].filter(Boolean).join("\n\n");
}

/** Ids of attached invitations; the caller fetches them only when the mail has none inline. */
export function calendarAttachmentIds(payload: Record<string, unknown>): string[] {
  const { calendars, attachmentIds } = mailExtras(payload, null, 0);
  return calendars.length > 0 ? [] : attachmentIds;
}

interface MailExtras { calendars: string[]; attachmentIds: string[]; forwarded: string[] }

/** Without `options` forwarded mails are passed over: only the mail's own invitations count. */
function mailExtras(
  part: Record<string, unknown>, options: InviteTextOptions | null, depth: number,
): MailExtras {
  const result: MailExtras = { calendars: [], attachmentIds: [], forwarded: [] };
  if (depth > MAX_DEPTH) return result;
  const children = partChildren(part);
  if (mimeType(part) === "message/rfc822") {
    if (children[0] && options) result.forwarded.push(forwardedText(children[0], options, depth + 1));
    return result;
  }
  if (isCalendar(part)) {
    const body = record(part.body ?? {}, "Gmail body");
    if (typeof body.data === "string" && body.data) {
      result.calendars.push(decodeWith(charsetParameter(contentType(part)), Buffer.from(body.data, "base64url")));
    } else if (typeof body.attachmentId === "string") result.attachmentIds.push(body.attachmentId);
  }
  for (const child of children) {
    const extras = mailExtras(child, options, depth + 1);
    result.calendars.push(...extras.calendars);
    result.attachmentIds.push(...extras.attachmentIds);
    result.forwarded.push(...extras.forwarded);
  }
  return result;
}

function forwardedText(message: Record<string, unknown>, options: InviteTextOptions, depth: number): string {
  const headers = readGmailHeaders(message.headers);
  const lines = (["From", "Date", "Subject"] as const).flatMap((name) => {
    const value = headers[name.toLowerCase()];
    return value ? [`${name}: ${value}`] : [];
  });
  return ["---------- Forwarded message ----------", ...lines, "", readBody(message, [], options, depth)].join("\n");
}

function isCalendar(part: Record<string, unknown>): boolean {
  return ["text/calendar", "application/ics"].includes(mimeType(part)) ||
    typeof part.filename === "string" && /\.ics$/iu.test(part.filename.trim());
}

function partChildren(part: Record<string, unknown>): Record<string, unknown>[] {
  return Array.isArray(part.parts) ? part.parts.map((item) => record(item, "Gmail part")) : [];
}

function readPart(part: Record<string, unknown>, depth: number): BodyChunk | null {
  if (depth > MAX_DEPTH || isAttachment(part)) return null;
  const mime = mimeType(part);
  if (mime === "message/rfc822") return null; // read on its own, with its sender and subject
  const children = partChildren(part);
  if (mime.startsWith("multipart/") || children.length > 0) {
    const chunks = children.flatMap((child) => readPart(child, depth + 1) ?? []);
    const text = mime === "multipart/alternative" ? pickAlternative(chunks) : joinInline(chunks);
    return text ? { kind: "nested", text } : null;
  }
  if (mime !== "text/plain" && mime !== "text/html") return null;
  const text = decodeBody(part, mime);
  return text ? { kind: mime === "text/html" ? "html" : "plain", text } : null;
}

/** Some systems put "this mail needs an HTML viewer" where the plain text belongs. */
const PLACEHOLDER_SHARE = 5;

function pickAlternative(chunks: BodyChunk[]): string {
  const plain = chunks.find((chunk) => chunk.kind === "plain");
  const rich = chunks.find((chunk) => chunk.kind === "nested") ?? chunks.find((chunk) => chunk.kind === "html");
  if (plain && rich && plain.text.length < 200 && plain.text.length * PLACEHOLDER_SHARE < rich.text.length) return rich.text;
  return (plain ?? rich)?.text ?? "";
}

function joinInline(chunks: BodyChunk[]): string {
  const preferred = chunks.filter((chunk) => chunk.kind !== "html");
  return (preferred.length > 0 ? preferred : chunks).map((chunk) => chunk.text).join("\n");
}

/** Gmail marks attachments with a filename or an attachmentId instead of inline data. */
function isAttachment(part: Record<string, unknown>): boolean {
  const body = record(part.body ?? {}, "Gmail body");
  if (typeof part.filename === "string" && part.filename.trim()) return true;
  if (typeof body.attachmentId === "string" && body.attachmentId) return true;
  const disposition = readGmailHeaders(part.headers)["content-disposition"] ?? "";
  return /^\s*attachment\b/iu.test(disposition);
}

/** RFC 2045: a part without a Content-Type is text/plain. */
function mimeType(part: Record<string, unknown>): string {
  return typeof part.mimeType === "string" && part.mimeType.trim()
    ? part.mimeType.trim().toLowerCase() : "text/plain";
}

/** Gmail returns part bytes in the part's own charset (often GB2312/GBK), not UTF-8. */
function decodeBody(part: Record<string, unknown>, mime: string): string {
  const body = record(part.body ?? {}, "Gmail body");
  if (typeof body.data !== "string") return "";
  const bytes = Buffer.from(body.data, "base64url");
  if (mime === "text/html") return htmlToPlainText(decodeHtmlBytes(bytes, contentType(part)));
  return boundedMailText(decodeWith(charsetParameter(contentType(part)), bytes));
}

function contentType(part: Record<string, unknown>): string | null {
  return readGmailHeaders(part.headers)["content-type"] ?? null;
}
