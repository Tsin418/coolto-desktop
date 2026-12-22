import assert from "node:assert/strict";
import test from "node:test";

import { GmailInboxAdapter } from "../src/inbox-signals/gmail-inbox-adapter.js";
import type { MailConnection } from "../src/inbox-signals/inbox-signal-types.js";
import { OutlookInboxAdapter } from "../src/inbox-signals/outlook-inbox-adapter.js";
import { mailLoop, mailMessage, pagesAdapter } from "./support/inbox-loop-fixture.js";

// ExternalSignal refuses a blank sender/subject, and a mail nobody can classify keeps
// task_wait / task_complete refused for good. A present-but-empty header must not do that.
const BLANKS = ["", "   ", "\t"];

async function withFetch<T>(respond: (url: URL) => Response, run: () => Promise<T>): Promise<T> {
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request) => respond(new URL(String(input)))) as typeof fetch;
  try { return await run(); } finally { globalThis.fetch = original; }
}

const connection = (provider: "gmail" | "outlook"): MailConnection => ({
  id: `${provider}-1`, provider, accountEmail: "me@example.com", accessToken: async () => "token",
});

test("Gmail names a mail whose Subject or From header is present but blank", async () => {
  for (const blank of BLANKS) {
    const page = await withFetch((url) => url.pathname.endsWith("/history")
      ? Response.json({ historyId: "9", history: [{ id: "2", messagesAdded: [{ message: { id: "m-1" } }] }] })
      : Response.json({ id: "m-1", internalDate: "1788256800000", payload: {
        mimeType: "text/plain",
        headers: [{ name: "From", value: blank }, { name: "Subject", value: blank }],
        body: { data: Buffer.from("hi").toString("base64url") },
      } }),
    () => new GmailInboxAdapter().fetch({ connection: connection("gmail"), cursor: "1", maxResults: 5 }));
    assert.equal(page.messages[0]?.subject, "(no subject)");
    assert.equal(page.messages[0]?.sender, "unknown");
  }
});

test("Outlook names a mail whose subject or sender is blank", async () => {
  for (const blank of BLANKS) {
    const page = await withFetch(() => Response.json({
      value: [{
        id: "o-1", internetMessageId: null, receivedDateTime: "2026-12-10T10:00:00Z",
        from: { emailAddress: { address: blank } }, subject: blank,
        body: { contentType: "text", content: "hi" }, isDraft: false,
      }],
      "@odata.deltaLink": "https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages/delta?$deltatoken=a",
    }), () => new OutlookInboxAdapter().fetch({ connection: connection("outlook"), cursor: null, maxResults: 5 }));
    assert.equal(page.messages[0]?.subject, "(no subject)");
    assert.equal(page.messages[0]?.sender, "unknown");
  }
});

test("a blank-envelope mail already stored by an earlier release can be classified, so the loop waits", async () => {
  // The adapters now fill these in; evidence saved before that still holds the blanks.
  const loop = await mailLoop(pagesAdapter([mailMessage("m-1", { sender: " ", subject: "" })]));
  const [event] = await loop.controller.fetch({ connectionId: "gmail-1" });
  const signal = await loop.controller.record({
    eventId: event!.eventId, kind: "other", confidence: 90, applicationId: null,
    rationale: "Not a recruiting mail.", evidenceQuotes: [],
  });
  assert.equal(signal.subject, "(no subject)");
  assert.equal(signal.sender, "unknown");
  assert.equal((await loop.wait()).status, "waiting");
});
