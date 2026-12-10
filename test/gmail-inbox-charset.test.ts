import assert from "node:assert/strict";
import test from "node:test";

import { GmailInboxAdapter } from "../src/inbox-signals/gmail-inbox-adapter.js";
import type { MailConnection } from "../src/inbox-signals/inbox-signal-types.js";

const gmail: MailConnection = {
  id: "gmail-1", provider: "gmail", accountEmail: "user@example.com",
  accessToken: async () => "gmail-token",
};

// "面试邀请" (interview invitation) encoded as GB2312.
const GB2312_INTERVIEW = Buffer.from([0xc3, 0xe6, 0xca, 0xd4, 0xd1, 0xfb, 0xc7, 0xeb]);

function headers(contentType: string) {
  return [
    { name: "From", value: "hr@example.cn" },
    { name: "Subject", value: "Interview" },
    { name: "Content-Type", value: contentType },
  ];
}

async function fetchOne(payload: unknown): Promise<string | undefined> {
  const bodies: unknown[] = [
    { historyId: "100" },
    { messages: [{ id: "m-1" }] },
    { id: "m-1", internalDate: "1787432400000", payload },
  ];
  const original = globalThis.fetch;
  globalThis.fetch = (async () => {
    const body = bodies.shift();
    if (body === undefined) return new Response("missing fixture", { status: 500 });
    return new Response(JSON.stringify(body), {
      status: 200, headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  try {
    const page = await new GmailInboxAdapter().fetch({
      connection: gmail, cursor: null, maxResults: 10,
    });
    return page.messages[0]?.bodyText;
  } finally { globalThis.fetch = original; }
}

test("Gmail decodes a GB2312 text/plain part with its declared charset", async () => {
  const text = await fetchOne({
    mimeType: "text/plain",
    headers: headers("text/plain; charset=\"GB2312\""),
    body: { data: GB2312_INTERVIEW.toString("base64url") },
  });
  assert.equal(text, "面试邀请");
});

test("Gmail decodes a GBK text/html child part using the part's headers", async () => {
  const html = Buffer.concat([Buffer.from("<p>"), GB2312_INTERVIEW, Buffer.from("</p>")]);
  const text = await fetchOne({
    mimeType: "multipart/alternative",
    headers: headers("multipart/alternative; boundary=x"),
    body: { size: 0 },
    parts: [{
      mimeType: "text/html",
      headers: [{ name: "Content-Type", value: "text/html; charset=gbk" }],
      body: { data: html.toString("base64url") },
    }],
  });
  assert.equal(text, "面试邀请");
});

test("Gmail keeps UTF-8 parts without a charset parameter unchanged", async () => {
  const text = await fetchOne({
    mimeType: "text/plain",
    headers: headers("text/plain"),
    body: { data: Buffer.from("请于周五面试").toString("base64url") },
  });
  assert.equal(text, "请于周五面试");
});
