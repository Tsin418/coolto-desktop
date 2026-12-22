import assert from "node:assert/strict";
import test from "node:test";

import { GmailInboxAdapter } from "../src/inbox-signals/gmail-inbox-adapter.js";
import type { MailConnection } from "../src/inbox-signals/inbox-signal-types.js";
import { htmlToPlainText } from "../src/inbox-signals/mail-text.js";

// HTML-only mail is converted on the Electron main process before the 20,000-character cap.
const BOUND_MS = 1_000;
const SIZE = 400_000;
const HOSTILE_BODIES: Record<string, string> = {
  "stray <": "a < b ", "unclosed tag": "<a ", "bare <": "<", "unclosed <style>": "<style>",
  "unclosed <script>": "<script>", "</style without >": "<style></style", "unclosed comment": "<!-- ",
  "< and spaces": "<      ", "many breaks": " \n ", "unfinished entity": "&#1",
};

for (const [name, unit] of Object.entries(HOSTILE_BODIES)) {
  test(`a 400 KB HTML mail of ${name} converts without freezing the app`, () => {
    const body = unit.repeat(Math.ceil(SIZE / unit.length));
    for (const html of [`<p>Interview update</p>${body}`, `<p>Interview update</p>${body}>`]) {
      const started = performance.now();
      const text = htmlToPlainText(html);
      const elapsed = performance.now() - started;
      assert.ok(elapsed < BOUND_MS, `main thread blocked ${elapsed.toFixed(0)} ms`);
      assert.match(text, /^Interview update/u);
      assert.ok(text.length <= 20_000);
    }
  });
}

test("a hostile HTML-only Gmail mail does not freeze the poll", async () => {
  const connection: MailConnection = {
    id: "gmail-1", provider: "gmail", accountEmail: "me@example.com", accessToken: async () => "token",
  };
  const html = `<p>Interview update</p>${"a < b ".repeat(64_000)}`;
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request) =>
    new URL(String(input)).pathname.endsWith("/history")
      ? Response.json({ historyId: "9", history: [{ id: "2", messagesAdded: [{ message: { id: "m-1" } }] }] })
      : Response.json({ id: "m-1", internalDate: "1788256800000", payload: {
        mimeType: "text/html", headers: [{ name: "Content-Type", value: "text/html; charset=utf-8" }],
        body: { data: Buffer.from(html).toString("base64url") },
      } })) as typeof fetch;
  const started = performance.now();
  try {
    const page = await new GmailInboxAdapter().fetch({ connection, cursor: "1", maxResults: 10 });
    assert.match(page.messages[0]?.bodyText ?? "", /^Interview update/u);
  } finally { globalThis.fetch = original; }
  assert.ok(performance.now() - started < BOUND_MS);
});

test("escaped markup is decoded once and stays text", () => {
  assert.equal(htmlToPlainText("<p>Use &amp;lt;b&amp;gt; tags</p>"), "Use &lt;b&gt; tags");
  assert.equal(htmlToPlainText("<p>C++ &lt;vector&gt; &amp; STL</p>"), "C++ <vector> & STL");
});

test("numeric and named character references are decoded", () => {
  assert.equal(
    htmlToPlainText("<p>&#38754;&#35797;&#26102;&#38388;&#xFF1A;12&#26376;24&#26085; 10:00&ndash;11:00 &rsquo;</p>"),
    "面试时间：12月24日 10:00–11:00 ’",
  );
  assert.equal(htmlToPlainText("Ren&eacute;e &Eacute;cole&nbsp;&middot;&#160;&euro;30k &#x1F389;"),
    "Renée École · €30k 🎉");
  assert.equal(htmlToPlainText("&bogus; &#0; &#xD800; &#x110000; AT&T a&b;"),
    "&bogus; &#0; &#xD800; &#x110000; AT&T a&b;");
});

test("styles, scripts and Outlook-only comments stay out of the text", () => {
  assert.equal(htmlToPlainText(
    "<head><STYLE type='text/css'>p > a {color:red}</STYLE ><script>if (a<b) x()</script></head>" +
    "<!--[if gte mso 9]><xml><o:PixelsPerInch>96</o:PixelsPerInch></xml><![endif]-->" +
    "<!--[if !mso]><!--><p>Interview <b>Monday</b></p><!--<![endif]-->",
  ), "Interview Monday");
  assert.equal(htmlToPlainText("<!-- never closed <p>Still readable</p>"), "Still readable");
});

test("a comparison in the text is not taken for a tag", () => {
  assert.equal(htmlToPlainText("<p>30k < base < 50k, bonus > 10%</p>"), "30k < base < 50k, bonus > 10%");
});

test("blank lines of a CRLF table layout collapse instead of using up the length limit", () => {
  const row = "<tr>\r\n  <td>\r\n  &nbsp;\r\n  </td>\r\n</tr>\r\n";
  const text = htmlToPlainText(`<table>${row.repeat(3_000)}</table><p>Interview: Monday 10:00</p>`);
  assert.equal(text, "Interview: Monday 10:00");
  assert.equal(htmlToPlainText("<p>one</p>\r\n\r\n\r\n<p>two<br>three</p>"), "one\n\ntwo\nthree");
});
