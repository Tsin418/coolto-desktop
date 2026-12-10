import assert from "node:assert/strict";
import test from "node:test";

import { GmailInboxAdapter } from "../src/inbox-signals/gmail-inbox-adapter.js";
import type { MailConnection } from "../src/inbox-signals/inbox-signal-types.js";

const gmail: MailConnection = {
  id: "gmail-1", provider: "gmail", accountEmail: "user@example.com",
  accessToken: async () => "gmail-token",
};
type Reply = { status: number; body: unknown };
type Route = (path: string, url: URL) => Reply | undefined;
const ok = (body: unknown): Reply => ({ status: 200, body });

function message(id: string): Record<string, unknown> {
  return {
    id, internalDate: "1788256800000", payload: {
      mimeType: "text/plain", headers: [{ name: "From", value: "hr@example.com" }],
      body: { data: Buffer.from(`Body ${id}`).toString("base64url") },
    },
  };
}

function mockFetch(route: Route, calls: URL[]): () => void {
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = new URL(String(input));
    calls.push(url);
    const path = url.pathname.replace("/gmail/v1/users/me", "");
    const reply = route(path, url) ?? { status: 599, body: { error: `unrouted ${path}` } };
    return Response.json(reply.body, { status: reply.status });
  }) as typeof fetch;
  return () => { globalThis.fetch = original; };
}

const paths = (calls: URL[]) => calls.map((url) => url.pathname.replace("/gmail/v1/users/me", ""));

test("Gmail first sync keeps paging messages.list on later polls before switching to history", async () => {
  const calls: URL[] = [];
  const restore = mockFetch((path, url) => {
    if (path === "/profile") return ok({ historyId: "900" });
    if (path === "/messages") {
      const token = url.searchParams.get("pageToken");
      if (!token) return ok({ messages: [{ id: "m1" }, { id: "m2" }], nextPageToken: "older-1" });
      if (token === "older-1") return ok({ messages: [{ id: "m3" }, { id: "m4" }], nextPageToken: "older-2" });
      if (token === "older-2") return ok({ messages: [{ id: "m5" }] });
    }
    if (path.startsWith("/messages/")) return ok(message(path.slice(10)));
    if (path === "/history") return ok({ historyId: "905" });
    return undefined;
  }, calls);
  try {
    const adapter = new GmailInboxAdapter();
    const seen: string[] = [];
    let cursor: string | null = null;
    for (let poll = 0; poll < 3; poll += 1) {
      const page = await adapter.fetch({ connection: gmail, cursor, maxResults: 2 });
      seen.push(...page.messages.map((item) => item.sourceMessageId));
      cursor = page.cursor;
    }
    assert.deepEqual(seen, ["m1", "m2", "m3", "m4", "m5"]);
    assert.equal(cursor, "900", "after the last list page the cursor is the plain pre-list historyId");
    assert.equal(paths(calls).filter((path) => path === "/profile").length, 1);
    assert.ok(!paths(calls).includes("/history"), "history must wait until the window is fully listed");
    const continued = calls.filter((url) => url.searchParams.has("pageToken"));
    assert.equal(continued.length, 2);
    for (const url of continued) {
      assert.equal(url.searchParams.get("q"), "newer_than:30d");
      assert.equal(url.searchParams.get("labelIds"), "INBOX");
    }

    calls.length = 0;
    const next = await adapter.fetch({ connection: gmail, cursor, maxResults: 2 });
    assert.equal(calls[0]?.searchParams.get("startHistoryId"), "900");
    assert.equal(next.cursor, "905");
  } finally { restore(); }
});

test("Gmail keeps reading a stored plain historyId cursor through history.list", async () => {
  const calls: URL[] = [];
  const restore = mockFetch((path) => {
    if (path === "/history") return ok({ historyId: "77", history: [{ id: "71", messagesAdded: [{ message: { id: "h1" } }] }] });
    if (path.startsWith("/messages/")) return ok(message(path.slice(10)));
    return undefined;
  }, calls);
  try {
    const page = await new GmailInboxAdapter().fetch({ connection: gmail, cursor: "70", maxResults: 5 });
    assert.deepEqual(page.messages.map((item) => item.sourceMessageId), ["h1"]);
    assert.equal(page.cursor, "71");
    assert.equal(calls[0]?.searchParams.get("startHistoryId"), "70");
  } finally { restore(); }
});

test("Gmail restarts the first sync when a stored list pageToken is rejected", async () => {
  const calls: URL[] = [];
  let rejectToken = false;
  const restore = mockFetch((path, url) => {
    if (path === "/profile") return ok({ historyId: rejectToken ? "950" : "900" });
    if (path === "/messages") {
      if (!url.searchParams.has("pageToken")) return ok({ messages: [{ id: "m1" }], nextPageToken: "older-1" });
      return { status: 400, body: { error: { message: "Invalid pageToken" } } };
    }
    if (path.startsWith("/messages/")) return ok(message(path.slice(10)));
    return undefined;
  }, calls);
  try {
    const adapter = new GmailInboxAdapter();
    const first = await adapter.fetch({ connection: gmail, cursor: null, maxResults: 1 });
    assert.notEqual(first.cursor, "900", "an unfinished listing must not jump straight to history");
    rejectToken = true;
    const second = await adapter.fetch({ connection: gmail, cursor: first.cursor, maxResults: 1 });
    assert.deepEqual(second.messages.map((item) => item.sourceMessageId), ["m1"]);
    assert.equal(paths(calls).filter((path) => path === "/profile").length, 2);
    assert.notEqual(second.cursor, first.cursor);
  } finally { restore(); }
});
