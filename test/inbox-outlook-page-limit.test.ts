import assert from "node:assert/strict";
import test from "node:test";

import { OutlookInboxAdapter } from "../src/inbox-signals/outlook-inbox-adapter.js";
import type { MailConnection } from "../src/inbox-signals/inbox-signal-types.js";

const outlook: MailConnection = {
  id: "outlook-1", provider: "outlook", accountEmail: "user@example.com",
  accessToken: async () => "graph-token",
};
const BASE = "https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages/delta";

test("Outlook returns gathered messages with the nextLink cursor at the page limit", async () => {
  const urls: string[] = [];
  const original = globalThis.fetch;
  // Sparse delta: each page carries one draft (skipped) plus one real message every 10 pages.
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = new URL(String(input));
    urls.push(url.toString());
    const n = Number(url.searchParams.get("$skiptoken") ?? "0");
    const value: unknown[] = [{ id: `d${n}`, isDraft: true, receivedDateTime: "2026-09-01T00:00:00Z" }];
    if (n % 10 === 0) {
      value.push({
        id: `m${n}`, receivedDateTime: "2026-09-01T10:00:00Z", subject: `m${n}`,
        from: { emailAddress: { address: "a@b.c" } }, body: { contentType: "text", content: "x" },
      });
    }
    return Response.json({ value, "@odata.nextLink": `${BASE}?$skiptoken=${n + 1}` });
  }) as typeof fetch;
  try {
    const adapter = new OutlookInboxAdapter();
    const first = await adapter.fetch({ connection: outlook, cursor: `${BASE}?$deltatoken=saved`, maxResults: 25 });
    assert.equal(urls.length, 50);
    assert.deepEqual(first.messages.map((item) => item.sourceMessageId), ["m0", "m10", "m20", "m30", "m40"]);
    assert.equal(first.cursor, `${BASE}?$skiptoken=50`);

    urls.length = 0;
    const second = await adapter.fetch({ connection: outlook, cursor: first.cursor, maxResults: 25 });
    assert.equal(urls[0], first.cursor, "the next poll continues where the last one stopped");
    assert.equal(second.messages[0]?.sourceMessageId, "m50");
  } finally { globalThis.fetch = original; }
});
