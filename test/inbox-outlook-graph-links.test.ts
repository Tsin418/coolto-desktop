import assert from "node:assert/strict";
import test from "node:test";

import { OutlookInboxAdapter } from "../src/inbox-signals/outlook-inbox-adapter.js";
import type { MailConnection } from "../src/inbox-signals/inbox-signal-types.js";

const outlook: MailConnection = {
  id: "outlook-1", provider: "outlook", accountEmail: "user@example.com",
  accessToken: async () => "graph-token",
};
const GRAPH = "https://graph.microsoft.com/v1.0/me";

// Link shapes from Microsoft's "Get incremental changes to messages in a folder"
// guide: Graph swaps the well-known folder name for its ID in returned links.
const DOCUMENTED = [
  `${GRAPH}/mailfolders('AQMkADNkNAAAgEMAAAA')/messages/delta`,
  `${GRAPH}/mailfolders/AQMkADNkNAAAgEMAAAA/messages/delta`,
  `${GRAPH}/mailFolders/AAMkAGUwNc4LTMzAAA=/messages/delta`,
  `${GRAPH}/mailFolders/inbox/messages/delta`,
];

function message(id: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id, internetMessageId: `<${id}@example.com>`, receivedDateTime: "2026-12-01T10:00:00Z",
    from: { emailAddress: { address: "jobs@example.com" } }, subject: `Subject ${id}`,
    body: { contentType: "text", content: "Body" }, isDraft: false, ...extra,
  };
}

function mockFetch(bodies: unknown[], urls: string[]): () => void {
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request) => {
    urls.push(input instanceof Request ? input.url : String(input));
    const body = bodies.shift();
    if (body === undefined) return new Response("missing fixture", { status: 500 });
    return new Response(JSON.stringify(body), {
      status: 200, headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  return () => { globalThis.fetch = original; };
}

test("Outlook accepts the nextLink and deltaLink shapes Graph documents", async () => {
  for (const base of DOCUMENTED) {
    const urls: string[] = [];
    const next = `${base}?$skiptoken=page-2`;
    const delta = `${base}?$deltatoken=done`;
    const restore = mockFetch([
      { value: [message("m-1")], "@odata.nextLink": next },
      { value: [message("m-2")], "@odata.deltaLink": delta },
    ], urls);
    try {
      const page = await new OutlookInboxAdapter().fetch({ connection: outlook, cursor: null, maxResults: 10 });
      assert.deepEqual(page.messages.map((item) => item.sourceMessageId), ["m-1", "m-2"], base);
      assert.equal(page.cursor, new URL(delta).toString(), base);
      assert.equal(urls[1], new URL(next).toString(), base);
    } finally { restore(); }
  }
});

test("a stored documented deltaLink is resumed as the cursor", async () => {
  const urls: string[] = [];
  const stored = `${DOCUMENTED[0]}?$deltatoken=previous`;
  const restore = mockFetch([{ value: [], "@odata.deltaLink": `${DOCUMENTED[0]}?$deltatoken=after` }], urls);
  try {
    const page = await new OutlookInboxAdapter().fetch({ connection: outlook, cursor: stored, maxResults: 10 });
    assert.equal(urls[0], new URL(stored).toString());
    assert.match(page.cursor, /deltatoken=after/u);
  } finally { restore(); }
});

test("Outlook still refuses cursors outside the mail-folder delta endpoint", async () => {
  for (const cursor of [
    "https://evil.example/v1.0/me/mailFolders/inbox/messages/delta",
    "https://graph.microsoft.com.evil.example/v1.0/me/mailFolders/inbox/messages/delta",
    `${GRAPH}/messages`,
    `${GRAPH}/sendMail`,
    `${GRAPH}/mailFolders/inbox/messages/delta/extra`,
    "https://graph.microsoft.com/v1.0/users/someone/mailFolders/inbox/messages/delta",
    "https://graph.microsoft.com/beta/me/mailFolders/inbox/messages/delta",
  ]) {
    await assert.rejects(new OutlookInboxAdapter().fetch({ connection: outlook, cursor, maxResults: 10 }),
      /cursor origin\/path/u, cursor);
  }
});

test("a message without a From header does not block the page", async () => {
  const urls: string[] = [];
  const delta = `${DOCUMENTED[0]}?$deltatoken=done`;
  const restore = mockFetch([{ value: [
    message("no-from", { from: null }),
    message("no-address", { from: { emailAddress: {} } }),
    message("ok"),
  ], "@odata.deltaLink": delta }], urls);
  try {
    const page = await new OutlookInboxAdapter().fetch({ connection: outlook, cursor: null, maxResults: 10 });
    assert.deepEqual(page.messages.map((item) => item.sender), ["unknown", "unknown", "jobs@example.com"]);
    assert.equal(page.cursor, new URL(delta).toString());
  } finally { restore(); }
});
