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

test("Gmail fetches messages with bounded concurrency and survives a 429", async () => {
  const history = Array.from({ length: 50 }, (_, index) => ({
    id: String(100 + index), messagesAdded: [{ message: { id: `m${index}` } }],
  }));
  let gets = 0;
  let inFlight = 0;
  let peak = 0;
  let throttled = 0;
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request) => {
    const path = new URL(String(input)).pathname.replace("/gmail/v1/users/me", "");
    if (path === "/history") return Response.json({ historyId: "200", history });
    gets += 1;
    const mine = gets;
    inFlight += 1;
    peak = Math.max(peak, inFlight);
    await new Promise((resolve) => setTimeout(resolve, 2));
    inFlight -= 1;
    if (mine === 7) {
      throttled += 1;
      return Response.json(
        { error: { code: 429, message: "Too many concurrent requests for user" } },
        { status: 429, headers: { "Retry-After": "0" } },
      );
    }
    return Response.json(message(path.slice("/messages/".length)));
  }) as typeof fetch;
  try {
    const page = await new GmailInboxAdapter().fetch({ connection: gmail, cursor: "99", maxResults: 50 });
    assert.equal(throttled, 1);
    assert.ok(peak <= 8, `peak concurrent messages.get was ${peak}`);
    assert.deepEqual(
      page.messages.map((item) => item.sourceMessageId),
      Array.from({ length: 50 }, (_, index) => `m${index}`),
      "results keep history order",
    );
    assert.equal(page.cursor, "149");
  } finally { globalThis.fetch = original; }
});
