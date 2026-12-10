import assert from "node:assert/strict";
import test from "node:test";

import { GmailInboxAdapter } from "../src/inbox-signals/gmail-inbox-adapter.js";
import type { MailConnection } from "../src/inbox-signals/inbox-signal-types.js";

const gmail: MailConnection = {
  id: "gmail-1", provider: "gmail", accountEmail: "user@example.com",
  accessToken: async () => "gmail-token",
};
const INTERNAL = "2026-09-01T10:00:00.000Z";

interface Fixture { date: string | null; internalDate?: string }

async function receivedAt(fixtures: Record<string, Fixture>, timeZone: string): Promise<Record<string, string>> {
  const previousZone = process.env.TZ;
  process.env.TZ = timeZone; // a zone-less Date header must not depend on the OS time zone
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request) => {
    const path = new URL(String(input)).pathname.replace("/gmail/v1/users/me", "");
    if (path === "/history") {
      return Response.json({
        historyId: "60",
        history: Object.keys(fixtures).map((id, index) => ({
          id: String(51 + index), messagesAdded: [{ message: { id } }],
        })),
      });
    }
    const id = path.slice("/messages/".length);
    const fixture = fixtures[id];
    if (!fixture) return new Response("unrouted", { status: 599 });
    return Response.json({
      id, ...(fixture.internalDate === undefined ? {} : { internalDate: fixture.internalDate }),
      payload: {
        mimeType: "text/plain",
        headers: [
          { name: "From", value: "hr@example.com" },
          ...(fixture.date === null ? [] : [{ name: "Date", value: fixture.date }]),
        ],
        body: { data: Buffer.from("hello").toString("base64url") },
      },
    });
  }) as typeof fetch;
  try {
    const page = await new GmailInboxAdapter().fetch({ connection: gmail, cursor: "50", maxResults: 10 });
    return Object.fromEntries(page.messages.map((item) => [item.sourceMessageId, item.receivedAt]));
  } finally {
    globalThis.fetch = original;
    if (previousZone === undefined) delete process.env.TZ; else process.env.TZ = previousZone;
  }
}

test("Gmail receivedAt uses internalDate, not the sender's Date header", async () => {
  for (const zone of ["Asia/Shanghai", "America/Los_Angeles"]) {
    const result = await receivedAt({
      noZone: { date: "Tue, 1 Sep 2026 10:00:00", internalDate: "1788256800000" },
      noYear: { date: "1 Sep 10:00:00 +0000", internalDate: "1788256800000" },
      wrongClock: { date: "Mon, 31 Aug 2026 23:00:00 +0000", internalDate: "1788256800000" },
    }, zone);
    assert.deepEqual(result, { noZone: INTERNAL, noYear: INTERNAL, wrongClock: INTERNAL }, zone);
  }
});

test("Gmail falls back to a Date header only when it carries an explicit zone", async () => {
  const before = Date.now();
  const result = await receivedAt({
    offset: { date: "Tue, 1 Sep 2026 18:00:00 +0800 (CST)" },
    gmt: { date: "1 Sep 2026 10:00 GMT" },
    named: { date: "Tue, 1 Sep 2026 03:00:00 PDT" },
    noZone: { date: "Tue, 1 Sep 2026 10:00:00" },
    invalidDay: { date: "Tue, 31 Feb 2026 10:00:00 +0000" },
    glued: { date: "Tue, 1 Sep 2026 18:00:00 GMT+0800" },
  }, "Asia/Shanghai");
  assert.equal(result.offset, INTERNAL);
  assert.equal(result.gmt, INTERNAL);
  assert.equal(result.named, INTERNAL);
  for (const id of ["noZone", "invalidDay", "glued"]) {
    const value = Date.parse(result[id] ?? "");
    assert.ok(value >= before && value <= Date.now(), `${id} must fall back to now, got ${result[id]}`);
  }
});
