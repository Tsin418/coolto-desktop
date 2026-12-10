import type {
  InboxIncrementalAdapter,
  InboxIncrementalPage,
  InboxMessagePayloadV1,
  MailConnection,
} from "./inbox-signal-types.js";
import { MailAuthorizedClient } from "./mail-authorized-client.js";
import { record, string } from "./mail-http.js";
import { boundedMailText, htmlToPlainText } from "./mail-text.js";

const ORIGIN = "https://graph.microsoft.com";
const PAGE_LIMIT = 50;
// Graph 返回的 nextLink/deltaLink 会把 inbox 换成文件夹 ID，写作 mailfolders('AQMk…')
// 或 mailFolders/AAMk…=（大小写不固定）；只认 origin 与 me/mailfolders/*/messages/delta 形状。
const DELTA_PATH = /^\/v1\.0\/me\/mailfolders(?:\/[^/]+|\([^/]+\))\/messages\/delta$/iu;

export class OutlookInboxAdapter implements InboxIncrementalAdapter {
  readonly provider = "outlook" as const;

  public async fetch(input: {
    connection: MailConnection; cursor: string | null; maxResults: number;
  }): Promise<InboxIncrementalPage> {
    const client = new MailAuthorizedClient(input.connection);
    let url = input.cursor
      ? validateCursor(input.cursor)
      : initialUrl(input.maxResults);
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
        messages.push(toMessage(input.connection.id, message));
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
    subject: typeof value.subject === "string" && value.subject
      ? value.subject : "(no subject)",
    receivedAt: new Date(string(value.receivedDateTime, "Graph receivedDateTime")).toISOString(),
    bodyText,
  };
}

// 无 From 头的邮件 Graph 返回 from: null；与 Gmail 一致记为 unknown，避免整页失败、cursor 永不前进。
function senderAddress(value: unknown): string {
  const emailAddress = value && typeof value === "object"
    ? (value as Record<string, unknown>).emailAddress : undefined;
  const address = emailAddress && typeof emailAddress === "object"
    ? (emailAddress as Record<string, unknown>).address : undefined;
  return typeof address === "string" && address ? address : "unknown";
}
