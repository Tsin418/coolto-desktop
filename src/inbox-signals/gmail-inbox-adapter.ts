import type {
  InboxIncrementalAdapter,
  InboxIncrementalPage,
  MailConnection,
} from "./inbox-signal-types.js";
import { MailAuthorizedClient } from "./mail-authorized-client.js";
import { MailHttpError, record, string } from "./mail-http.js";
import { fetchGmailMessages } from "./gmail-message.js";
import { formatGmailCursor, parseGmailCursor, type GmailSyncCursor } from "./gmail-sync-cursor.js";

const API = "https://gmail.googleapis.com/gmail/v1/users/me";
const HISTORY_PAGE_LIMIT = 20;

interface GmailRun {
  client: MailAuthorizedClient;
  connectionId: string;
  maxResults: number;
}

export class GmailInboxAdapter implements InboxIncrementalAdapter {
  readonly provider = "gmail" as const;

  public hasMore(cursor: string): boolean {
    return Boolean(parseGmailCursor(cursor)?.pageToken);
  }

  public async fetch(input: {
    connection: MailConnection; cursor: string | null; maxResults: number;
  }): Promise<InboxIncrementalPage> {
    const run: GmailRun = {
      client: new MailAuthorizedClient(input.connection),
      connectionId: input.connection.id,
      maxResults: input.maxResults,
    };
    const cursor = input.cursor ? parseGmailCursor(input.cursor) : null;
    if (!cursor) return this.#list(run, null);
    try {
      return cursor.phase === "list"
        ? await this.#list(run, cursor)
        : await this.#history(run, cursor.historyId, cursor.pageToken);
    } catch (error) {
      // 404: startHistoryId expired. 400 on a stored page token: Gmail no longer accepts it.
      if (error instanceof MailHttpError &&
          (error.status === 404 || (error.status === 400 && cursor.pageToken))) {
        return this.#list(run, null);
      }
      throw error;
    }
  }

  /**
   * First sync lists the last 30 days one page per poll. The historyId is read
   * before the first page so mail that arrives while paging is caught by history.
   */
  async #list(
    run: GmailRun,
    resume: Extract<GmailSyncCursor, { phase: "list" }> | null,
  ): Promise<InboxIncrementalPage> {
    const historyId = resume?.historyId ?? string(
      record(await run.client.json(`${API}/profile`), "Gmail profile").historyId,
      "Gmail historyId",
    );
    const query = new URLSearchParams({
      labelIds: "INBOX", q: "newer_than:30d", maxResults: String(run.maxResults),
      ...(resume ? { pageToken: resume.pageToken } : {}),
    });
    const page = record(
      await run.client.json(`${API}/messages?${query.toString()}`),
      "Gmail messages.list",
    );
    const ids = readMessageIds(page.messages).slice(0, run.maxResults);
    const next = typeof page.nextPageToken === "string" ? page.nextPageToken : "";
    const cursor = formatGmailCursor(next
      ? { phase: "list", historyId, pageToken: next }
      : { phase: "history", historyId });
    return { messages: await fetchGmailMessages(run.client, run.connectionId, ids), cursor };
  }

  async #history(
    run: GmailRun,
    startHistoryId: string,
    resumePageToken: string | undefined,
  ): Promise<InboxIncrementalPage> {
    let pageToken = resumePageToken;
    let cursor = startHistoryId;
    const ids = new Set<string>();
    let truncated = false;
    for (let pageNumber = 0; pageNumber < HISTORY_PAGE_LIMIT; pageNumber += 1) {
      const query = new URLSearchParams({
        startHistoryId, labelId: "INBOX", historyTypes: "messageAdded",
        maxResults: "500", ...(pageToken ? { pageToken } : {}),
      });
      const page = record(
        await run.client.json(`${API}/history?${query.toString()}`),
        "Gmail history.list",
      );
      cursor = typeof page.historyId === "string" ? page.historyId : cursor;
      for (const entry of Array.isArray(page.history) ? page.history : []) {
        const history = record(entry, "Gmail history");
        for (const added of Array.isArray(history.messagesAdded)
          ? history.messagesAdded : []) {
          const message = record(record(added, "Gmail messageAdded").message, "Gmail message");
          if (typeof message.id === "string") ids.add(message.id);
        }
        if (typeof history.id === "string") cursor = history.id;
        if (ids.size >= run.maxResults) { truncated = true; break; }
      }
      if (truncated) break;
      pageToken = typeof page.nextPageToken === "string" ? page.nextPageToken : undefined;
      if (!pageToken) break;
      if (pageNumber === HISTORY_PAGE_LIMIT - 1) {
        // Out of pages for this poll: keep what was gathered and resume at the next page.
        cursor = formatGmailCursor({ phase: "history", historyId: startHistoryId, pageToken });
      }
    }
    // Keep the computed cursor even when some ids were deleted, so the next
    // poll moves past them instead of resetting the whole sync.
    return { messages: await fetchGmailMessages(run.client, run.connectionId, [...ids]), cursor };
  }
}

function readMessageIds(value: unknown): string[] {
  return (Array.isArray(value) ? value : []).flatMap((item) => {
    const id = record(item, "Gmail message ref").id;
    return typeof id === "string" ? [id] : [];
  });
}
