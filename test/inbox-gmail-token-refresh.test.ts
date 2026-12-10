import assert from "node:assert/strict";
import test from "node:test";

import { GmailInboxAdapter } from "../src/inbox-signals/gmail-inbox-adapter.js";
import type { MailConnection } from "../src/inbox-signals/inbox-signal-types.js";
import { MailHttpError } from "../src/inbox-signals/mail-http.js";

function connection(tokens: (call: number) => string): MailConnection & { calls: () => number } {
  let calls = 0;
  return {
    id: "gmail-1", provider: "gmail", accountEmail: "user@example.com",
    accessToken: async () => tokens(++calls), calls: () => calls,
  };
}

function mockFetch(rejected: (token: string, request: number) => boolean): {
  seen: string[]; restore: () => void;
} {
  const original = globalThis.fetch;
  const seen: string[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const token = new Headers(init?.headers).get("Authorization")?.replace("Bearer ", "") ?? "";
    seen.push(token);
    if (rejected(token, seen.length)) {
      return Response.json({ error: { code: 401, message: "Invalid Credentials" } }, { status: 401 });
    }
    const path = new URL(String(input)).pathname.replace("/gmail/v1/users/me", "");
    if (path === "/history") {
      return Response.json({ historyId: "60", history: [{ id: "51", messagesAdded: [{ message: { id: "m1" } }] }] });
    }
    return Response.json({
      id: "m1", internalDate: "1788256800000", payload: {
        mimeType: "text/plain", headers: [{ name: "From", value: "hr@example.com" }],
        body: { data: Buffer.from("hello").toString("base64url") },
      },
    });
  }) as typeof fetch;
  return { seen, restore: () => { globalThis.fetch = original; } };
}

test("Gmail asks for a new token once and retries a request that got 401 mid-run", async () => {
  // The provider still hands out t1 when messages.get starts, but Google already rejects it.
  const mail = connection((call) => (call <= 2 ? "t1" : "t2"));
  const { seen, restore } = mockFetch((token, request) => token === "t1" && request >= 2);
  try {
    const page = await new GmailInboxAdapter().fetch({ connection: mail, cursor: "50", maxResults: 5 });
    assert.deepEqual(page.messages.map((item) => item.sourceMessageId), ["m1"]);
    assert.deepEqual(seen, ["t1", "t1", "t2"]);
  } finally { restore(); }
});

test("Gmail surfaces the 401 when the provider has no different token to offer", async () => {
  const mail = connection(() => "t1");
  const { seen, restore } = mockFetch(() => true);
  try {
    await assert.rejects(
      new GmailInboxAdapter().fetch({ connection: mail, cursor: "50", maxResults: 5 }),
      (error: unknown) => error instanceof MailHttpError && error.status === 401,
    );
    assert.deepEqual(seen, ["t1"], "the same rejected token is not replayed");
    assert.equal(mail.calls(), 2);
  } finally { restore(); }
});

test("Gmail retries a 401 at most once", async () => {
  const mail = connection((call) => `t${call}`);
  const { seen, restore } = mockFetch(() => true);
  try {
    await assert.rejects(
      new GmailInboxAdapter().fetch({ connection: mail, cursor: "50", maxResults: 5 }),
      (error: unknown) => error instanceof MailHttpError && error.status === 401,
    );
    assert.deepEqual(seen, ["t1", "t2"]);
  } finally { restore(); }
});
