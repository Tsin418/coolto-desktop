import assert from "node:assert/strict";
import test from "node:test";

import { GmailInboxAdapter } from "../src/inbox-signals/gmail-inbox-adapter.js";
import type { MailConnection } from "../src/inbox-signals/inbox-signal-types.js";

const gmail: MailConnection = {
  id: "gmail-1", provider: "gmail", accountEmail: "user@example.com",
  accessToken: async () => "gmail-token",
};

function message(id: string): Record<string, unknown> {
  return {
    id, internalDate: "1788256800000", payload: {
      mimeType: "text/plain", headers: [{ name: "From", value: "hr@example.com" }],
      body: { data: Buffer.from(`Body ${id}`).toString("base64url") },
    },
  };
}

test("Gmail history keeps gathered messages and resumes at the next page after the page limit", async () => {
  const historyCalls: URL[] = [];
  const original = globalThis.fetch;
  // Sparse pages: every page has one history record and points to the next page.
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = new URL(String(input));
    const path = url.pathname.replace("/gmail/v1/users/me", "");
    if (path === "/history") {
      historyCalls.push(url);
      const n = Number(url.searchParams.get("pageToken")?.slice(1) ?? "0");
      return Response.json({
        historyId: "999",
        history: [{ id: String(100 + n), messagesAdded: [{ message: { id: `m${n}` } }] }],
        nextPageToken: `p${n + 1}`,
      });
    }
    if (path.startsWith("/messages/")) return Response.json(message(path.slice(10)));
    return new Response("unrouted", { status: 599 });
  }) as typeof fetch;
  try {
    const adapter = new GmailInboxAdapter();
    const first = await adapter.fetch({ connection: gmail, cursor: "50", maxResults: 50 });
    assert.equal(first.messages.length, 20);
    assert.equal(first.messages[0]?.sourceMessageId, "m0");
    assert.equal(first.messages[19]?.sourceMessageId, "m19");
    assert.equal(historyCalls.length, 20);

    historyCalls.length = 0;
    const second = await adapter.fetch({ connection: gmail, cursor: first.cursor, maxResults: 50 });
    assert.equal(historyCalls[0]?.searchParams.get("startHistoryId"), "50");
    assert.equal(historyCalls[0]?.searchParams.get("pageToken"), "p20");
    assert.equal(second.messages[0]?.sourceMessageId, "m20");
  } finally { globalThis.fetch = original; }
});
