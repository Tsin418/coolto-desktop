import assert from "node:assert/strict";
import test from "node:test";

import { GmailInboxAdapter } from "../src/inbox-signals/gmail-inbox-adapter.js";
import type { MailConnection } from "../src/inbox-signals/inbox-signal-types.js";

const gmail: MailConnection = {
  id: "gmail-1", provider: "gmail", accountEmail: "user@example.com",
  accessToken: async () => "gmail-token",
};
const b64 = (value: string): string => Buffer.from(value).toString("base64url");
const type = (value: string) => [{ name: "Content-Type", value }];
const text = (data: string, extra: Record<string, unknown> = {}) => ({
  mimeType: "text/plain", filename: "", headers: type("text/plain; charset=utf-8"),
  body: { data: b64(data) }, ...extra,
});
const html = (data: string) => ({
  mimeType: "text/html", filename: "", headers: type("text/html; charset=utf-8"),
  body: { data: b64(data) },
});
const pdf = { mimeType: "application/pdf", filename: "schedule.pdf", body: { attachmentId: "A2", size: 9000 } };
const mixed = (...parts: unknown[]) => ({ mimeType: "multipart/mixed", filename: "", body: { size: 0 }, parts });
const alternative = (...parts: unknown[]) => ({
  mimeType: "multipart/alternative", filename: "", body: { size: 0 }, parts,
});

async function bodyOf(payload: Record<string, unknown>): Promise<string | undefined> {
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request) => {
    const path = new URL(String(input)).pathname.replace("/gmail/v1/users/me", "");
    if (path === "/history") {
      return Response.json({ historyId: "9", history: [{ id: "2", messagesAdded: [{ message: { id: "m-1" } }] }] });
    }
    if (path === "/messages/m-1") {
      return Response.json({
        id: "m-1", internalDate: "1788256800000",
        payload: { headers: [{ name: "From", value: "hr@example.com" }], ...payload },
      });
    }
    return new Response("unrouted", { status: 599 });
  }) as typeof fetch;
  try {
    const page = await new GmailInboxAdapter().fetch({ connection: gmail, cursor: "1", maxResults: 10 });
    return page.messages[0]?.bodyText;
  } finally { globalThis.fetch = original; }
}

test("Gmail skips a text/plain attachment and reads the body inside multipart/alternative", async () => {
  const body = await bodyOf(mixed(
    alternative(text("Interview on Monday 10:00, please confirm."), html("<p>HTML twin</p>")),
    { ...text(""), filename: "notes.txt", body: { attachmentId: "ANGjdJ_1", size: 120 } },
  ));
  assert.equal(body, "Interview on Monday 10:00, please confirm.");
});

test("Gmail skips a small attachment Gmail inlined as data because it has a filename", async () => {
  const body = await bodyOf(mixed(
    text("ATTACHMENT CONTENTS", { filename: "notes.txt" }),
    alternative(text("Real body text."), html("<p>Real body text.</p>")),
  ));
  assert.equal(body, "Real body text.");
});

test("Gmail joins Apple Mail plain-text chunks split around an attachment", async () => {
  const body = await bodyOf(mixed(
    text("Hi, see the attached schedule."),
    pdf,
    text("Your interview is on 2026-09-03 14:00 HKT."),
  ));
  assert.equal(body, "Hi, see the attached schedule.\nYour interview is on 2026-09-03 14:00 HKT.");
});

test("Gmail joins HTML-only chunks of multipart/mixed when no plain text is present", async () => {
  const body = await bodyOf(mixed(
    html("<div>Hi, schedule attached.</div>"),
    pdf,
    html("<div>Interview at 14:00.</div>"),
  ));
  assert.equal(body, "Hi, schedule attached.\nInterview at 14:00.");
});

test("Gmail prefers the text/plain alternative over a split HTML rendition", async () => {
  const body = await bodyOf(alternative(
    text("Hi, schedule attached. Interview at 14:00."),
    mixed(html("<div>Hi, schedule attached.</div>"), pdf, html("<div>Interview at 14:00.</div>")),
  ));
  assert.equal(body, "Hi, schedule attached. Interview at 14:00.");
});

test("Gmail ignores parts marked Content-Disposition: attachment without a filename", async () => {
  const body = await bodyOf(mixed(
    text("Visible body."),
    { ...text("hidden"), headers: [...type("text/plain"), { name: "Content-Disposition", value: "attachment" }] },
  ));
  assert.equal(body, "Visible body.");
});
