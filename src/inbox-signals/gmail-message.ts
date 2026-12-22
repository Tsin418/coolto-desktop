import type { InboxMessagePayloadV1 } from "./inbox-signal-types.js";
import type { MailAuthorizedClient } from "./mail-authorized-client.js";
import { MailHttpError, record, string } from "./mail-http.js";
import { calendarAttachmentIds, readGmailBody, readGmailHeaders } from "./gmail-mime-body.js";
import { mailSender, mailSubject } from "./mail-text.js";

const API = "https://gmail.googleapis.com/gmail/v1/users/me";
/** Gmail rejects bursts of parallel calls per user with 429 "Too many concurrent requests". */
const MESSAGE_CONCURRENCY = 6;

/** Fetches messages in list order; ids that were deleted meanwhile are dropped. */
export async function fetchGmailMessages(
  client: MailAuthorizedClient,
  connectionId: string,
  ids: string[],
): Promise<InboxMessagePayloadV1[]> {
  const messages = await mapWithConcurrency(ids, MESSAGE_CONCURRENCY,
    (id) => messageIfPresent(client, connectionId, id));
  return messages.filter((message): message is InboxMessagePayloadV1 => message !== null);
}

/**
 * messages.get answers 404 for a message that was permanently deleted after
 * history.list / messages.list listed it. That means "this message is gone",
 * not "startHistoryId expired", so it must not reach the adapter's fallback.
 */
async function messageIfPresent(
  client: MailAuthorizedClient,
  connectionId: string,
  id: string,
): Promise<InboxMessagePayloadV1 | null> {
  try {
    const query = new URLSearchParams({ format: "full" });
    const message = record(
      await client.json(`${API}/messages/${encodeURIComponent(id)}?${query}`),
      "Gmail messages.get",
    );
    return toPayload(connectionId, message, await attachedCalendars(client, id, message));
  } catch (error) {
    if (error instanceof MailHttpError && error.status === 404) return null;
    throw error;
  }
}

/** Outlook and many recruiting systems send the time of an interview only in an attached invite.ics. */
async function attachedCalendars(
  client: MailAuthorizedClient, id: string, message: Record<string, unknown>,
): Promise<string[]> {
  const ids = calendarAttachmentIds(record(message.payload, "Gmail payload")).slice(0, 2);
  return Promise.all(ids.map(async (attachmentId) => {
    const attachment = record(await client.json(
      `${API}/messages/${encodeURIComponent(id)}/attachments/${encodeURIComponent(attachmentId)}`,
    ), "Gmail attachments.get");
    return typeof attachment.data === "string"
      ? Buffer.from(attachment.data, "base64url").toString("utf8") : "";
  }));
}

function toPayload(
  connectionId: string, message: Record<string, unknown>, calendars: string[],
): InboxMessagePayloadV1 {
  const payload = record(message.payload, "Gmail payload");
  const headers = readGmailHeaders(payload.headers);
  return {
    version: 1, provider: "gmail", connectionId, direction: "received",
    sourceMessageId: string(message.id, "Gmail message id"),
    internetMessageId: headers["message-id"] ?? null,
    sender: mailSender(headers.from),
    subject: mailSubject(headers.subject),
    receivedAt: new Date(receivedTime(message.internalDate, headers.date)).toISOString(),
    bodyText: readGmailBody(payload, calendars),
  };
}

/**
 * internalDate is Gmail's own receipt time in epoch ms. The Date header is
 * written by the sender and only used when it names its zone, since a
 * zone-less one would be read in this machine's time zone.
 */
function receivedTime(internalDate: unknown, dateHeader: string | undefined): number {
  const internal = typeof internalDate === "string" && /^\d{1,15}$/u.test(internalDate)
    ? Number(internalDate) : Number.NaN;
  if (internal > 0) return internal;
  return (dateHeader ? zonedHeaderTime(dateHeader) : null) ?? Date.now();
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const NAMED_ZONES: Record<string, number> = {
  ut: 0, utc: 0, gmt: 0, z: 0, edt: -240, est: -300, cdt: -300,
  cst: -360, mdt: -360, mst: -420, pdt: -420, pst: -480,
};
// RFC 5322 date-time: [day-of-week ","] day month year hour ":" minute [":" second] zone
const RFC5322_DATE = new RegExp(
  "^\\s*(?:[a-z]{3},\\s*)?(\\d{1,2})\\s+([a-z]{3})\\s+(\\d{4})\\s+(\\d{1,2}):(\\d{2})" +
  "(?::(\\d{2}))?\\s+([+-]\\d{4}|[a-z]{1,3})(?=\\s|\\(|$)", "iu",
);

export function zonedHeaderTime(value: string): number | null {
  const match = RFC5322_DATE.exec(value);
  const month = MONTHS.indexOf(match?.[2]?.toLowerCase() ?? "");
  const offset = zoneOffsetMinutes(match?.[7] ?? "");
  if (!match || month < 0 || offset === null) return null;
  const field = (index: number): number => Number(match[index] ?? "0");
  const [day, hour, minute, second] = [field(1), field(4), field(5), field(6)];
  if (hour > 23 || minute > 59 || second > 60) return null;
  const local = Date.UTC(field(3), month, day, hour, minute, second);
  if (new Date(local).getUTCDate() !== day) return null; // 31 Feb must not roll into March
  return local - offset * 60_000;
}

function zoneOffsetMinutes(zone: string): number | null {
  const numeric = /^([+-])(\d{2})(\d{2})$/u.exec(zone);
  if (numeric) {
    const minutes = Number(numeric[2]) * 60 + Number(numeric[3]);
    return Number(numeric[3]) > 59 ? null : (numeric[1] === "-" ? -minutes : minutes);
  }
  return NAMED_ZONES[zone.toLowerCase()] ?? null;
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  task: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  let failed = false;
  const worker = async (): Promise<void> => {
    while (!failed && next < items.length) {
      const index = next;
      next += 1;
      try {
        results[index] = await task(items[index] as T);
      } catch (error) {
        failed = true; // stop the other workers from starting new requests
        throw error;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
