import type {
  InboxIncrementalAdapter,
  InboxIncrementalPage,
  InboxMessagePayloadV1,
  MailConnection,
} from "./inbox-signal-types.js";
import { outlookInviteText } from "./outlook-event-message.js";
import { MailAuthorizedClient } from "./mail-authorized-client.js";
import { MailHttpError, record, string } from "./mail-http.js";
import { htmlToPlainText } from "./mail-html.js";
import { boundedMailText, mailSender, mailSubject } from "./mail-text.js";

const ORIGIN = "https://graph.microsoft.com";
const PAGE_LIMIT = 50;
// Graph 返回的 nextLink/deltaLink 会把 inbox 换成文件夹 ID，写作 mailfolders('AQMk…')
// 或 mailFolders/AAMk…=（大小写不固定）；只认 origin 与 me/mailfolders/*/messages/delta 形状。
const DELTA_PATH = /^\/v1\.0\/me\/mailfolders(?:\/[^/]+|\([^/]+\))\/messages\/delta$/iu;
// Graph 让保存的 delta token 失效时返回 410，或带这些错误码的其它 4xx。
const EXPIRED_SYNC_STATE = /syncStateNotFound|syncStateInvalid|resyncRequired/iu;

export class OutlookInboxAdapter implements InboxIncrementalAdapter {
  readonly provider = "outlook" as const;

  /** A nextLink carries `$skiptoken`; the deltaLink at the end carries `$deltatoken`. */
  public hasMore(cursor: string): boolean {
    return URL.canParse(cursor) && new URL(cursor).searchParams.has("$skiptoken");
  }

  public async fetch(input: {
    connection: MailConnection; cursor: string | null; maxResults: number;
  }): Promise<InboxIncrementalPage> {
    const first = initialUrl(input.maxResults);
    if (!input.cursor) return this.#delta(input, first);
    try {
      return await this.#delta(input, validateCursor(input.cursor));
    } catch (error) {
      // 失效的 cursor 每次轮询都会同样失败；重新列出最近 30 天，已有邮件由 dedupeKey 去重。
      if (isExpiredCursor(error)) return this.#delta(input, first);
      throw error;
    }
  }

  async #delta(
    input: { connection: MailConnection; maxResults: number },
    start: string,
  ): Promise<InboxIncrementalPage> {
    const client = new MailAuthorizedClient(input.connection);
    let url = start;
    const messages: InboxMessagePayloadV1[] = [];
    let cursor: string | null = null;
    for (let pageNumber = 0; pageNumber < PAGE_LIMIT; pageNumber += 1) {
      const page = record(await client.json(url, {
        Prefer: `outlook.body-content-type="text", odata.maxpagesize=${input.maxResults}`,
      }), "Graph message delta");
      // 已取回的页必须整页保留：cursor 会越过本页，丢弃即永久丢失。
      // maxResults 只在页与页之间截断。
      for (const item of Array.isArray(page.value) ? page.value : []) {
        const message = record(item, "Graph message");
        if (message["@removed"] || message.isDraft === true) continue;
        messages.push(toMessage(input.connection.id, message, await outlookInviteText(client, message)));
      }
      const next = page["@odata.nextLink"];
      if (typeof next === "string") {
        url = validateCursor(next);
        // 达到 maxResults 或本轮页数上限时停在页间：nextLink 作为 cursor，下次轮询从这里继续。
        if (messages.length >= input.maxResults || pageNumber === PAGE_LIMIT - 1) {
          cursor = url;
          break;
        }
        continue;
      }
      cursor = typeof page["@odata.deltaLink"] === "string"
        ? validateCursor(page["@odata.deltaLink"] as string) : null;
      break;
    }
    if (!cursor) throw new Error("Graph delta 未返回可恢复 cursor");
    return { messages, cursor };
  }
}

/** 404：cursor 指向的文件夹 ID 已不存在（如邮箱迁移）；首次同步用的是固定名称 inbox。 */
function isExpiredCursor(error: unknown): boolean {
  if (!(error instanceof MailHttpError)) return false;
  return error.status === 410 || error.status === 404 ||
    (error.status >= 400 && error.status < 500 && EXPIRED_SYNC_STATE.test(error.message));
}

function initialUrl(maxResults: number): string {
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const query = new URLSearchParams({
    changeType: "created",
    "$select": "id,internetMessageId,receivedDateTime,from,subject,body,isDraft",
    "$filter": `receivedDateTime ge ${since}`,
    "$top": String(maxResults),
  });
  return `${ORIGIN}/v1.0/me/mailFolders/inbox/messages/delta?${query}`;
}

function validateCursor(value: string): string {
  const url = new URL(value);
  if (url.origin !== ORIGIN || !DELTA_PATH.test(url.pathname)) {
    throw new Error("Graph delta cursor origin/path 无效");
  }
  return url.toString();
}

function toMessage(
  connectionId: string,
  value: Record<string, unknown>,
  inviteText: string,
): InboxMessagePayloadV1 {
  const body = record(value.body ?? {}, "Graph body");
  const content = typeof body.content === "string" ? body.content : "";
  const bodyText = body.contentType === "html"
    ? htmlToPlainText(content) : boundedMailText(content);
  return {
    version: 1, provider: "outlook", connectionId, direction: "received",
    sourceMessageId: string(value.id, "Graph message id"),
    internetMessageId: typeof value.internetMessageId === "string"
      ? value.internetMessageId : null,
    sender: senderAddress(value.from),
    subject: mailSubject(value.subject),
    receivedAt: new Date(string(value.receivedDateTime, "Graph receivedDateTime")).toISOString(),
    bodyText: [boundedMailText(bodyText, 20_000 - inviteText.length - 2), inviteText].filter(Boolean).join("\n\n"),
  };
}

// 无 From 头的邮件 Graph 返回 from: null；与 Gmail 一致记为 unknown，避免整页失败、cursor 永不前进。
function senderAddress(value: unknown): string {
  const emailAddress = value && typeof value === "object"
    ? (value as Record<string, unknown>).emailAddress : undefined;
  const { address, name } = (emailAddress && typeof emailAddress === "object" ? emailAddress : {}) as Record<string, unknown>;
  // As in the header of the mail: the name is often the only place that says who writes.
  const label = typeof name === "string" ? name.replace(/[<>\s]+/gu, " ").trim() : "";
  return mailSender(typeof address === "string" && address.trim() && label && label !== address
    ? `${label} <${address}>` : address);
}
