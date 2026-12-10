import assert from "node:assert/strict";
import test from "node:test";

import { OutlookInboxAdapter } from "../src/inbox-signals/outlook-inbox-adapter.js";
import type { MailConnection } from "../src/inbox-signals/inbox-signal-types.js";
import { MailHttpError } from "../src/inbox-signals/mail-http.js";

const BASE = "https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages/delta";

function connection(tokens: (call: number) => string): MailConnection {
  let calls = 0;
  return {
    id: "outlook-1", provider: "outlook", accountEmail: "user@example.com",
    accessToken: async () => tokens(++calls),
  };
}

const message = (id: string) => ({
  id, receivedDateTime: "2026-09-01T10:00:00Z", from: { emailAddress: { address: "a@b.c" } },
  subject: id, body: { contentType: "text", content: "x" }, isDraft: false,
});

function mockFetch(rejected: (token: string, request: number) => boolean): {
  seen: string[]; restore: () => void;
} {
  const original = globalThis.fetch;
  const seen: string[] = [];
  globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
    const token = new Headers(init?.headers).get("Authorization")?.replace("Bearer ", "") ?? "";
    seen.push(token);
    if (rejected(token, seen.length)) {
      return Response.json({
        error: { code: "InvalidAuthenticationToken", message: "Lifetime validation failed, the token is expired." },
      }, { status: 401 });
    }
    const page = seen.length;
    return Response.json(page >= 4
      ? { value: [message(`m${page}`)], "@odata.deltaLink": `${BASE}?$deltatoken=done` }
      : { value: [message(`m${page}`)], "@odata.nextLink": `${BASE}?$skiptoken=${page}` });
  }) as typeof fetch;
  return { seen, restore: () => { globalThis.fetch = original; } };
}

test("Outlook asks for a new token once and retries a page that got 401 mid-run", async () => {
  const mail = connection((call) => (call <= 2 ? "t1" : "t2"));
  const { seen, restore } = mockFetch((token, request) => token === "t1" && request >= 2);
  try {
    const page = await new OutlookInboxAdapter().fetch({
      connection: mail, cursor: `${BASE}?$deltatoken=saved`, maxResults: 10,
    });
    assert.deepEqual(seen, ["t1", "t1", "t2", "t2"]);
    assert.deepEqual(page.messages.map((item) => item.sourceMessageId), ["m1", "m3", "m4"]);
    assert.equal(page.cursor, `${BASE}?$deltatoken=done`);
  } finally { restore(); }
});

test("Outlook retries a 401 at most once and then surfaces it", async () => {
  const mail = connection((call) => `t${call}`);
  const { seen, restore } = mockFetch(() => true);
  try {
    await assert.rejects(
      new OutlookInboxAdapter().fetch({ connection: mail, cursor: `${BASE}?$deltatoken=saved`, maxResults: 10 }),
      (error: unknown) => error instanceof MailHttpError && error.status === 401,
    );
    assert.deepEqual(seen, ["t1", "t2"]);
  } finally { restore(); }
});
