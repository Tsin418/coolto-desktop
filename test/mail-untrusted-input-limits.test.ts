import assert from "node:assert/strict";
import test from "node:test";

import { mailFileText } from "../src/inbox-signals/mail-file-text.js";

const options = { language: "zh", deviceZone: "Asia/Shanghai" } as const;
const quotedPrintableMail = (body: string): Buffer => Buffer.from([
  "From: hr@acme.example", "Subject: Interview", "Date: Mon, 21 Dec 2026 02:00:00 +0000",
  "Content-Type: text/plain; charset=utf-8", "Content-Transfer-Encoding: quoted-printable", "", body,
].join("\r\n"), "latin1");

test("a mail file full of blanks does not freeze the app", () => {
  const started = performance.now();
  const value = mailFileText(quotedPrintableMail(`Hello${" ".repeat(400_000)}x`), options);
  assert.ok(performance.now() - started < 5_000, `took ${Math.round(performance.now() - started)} ms`);
  assert.match(value, /\n\nHello$/u);
});

test("a soft line break joins the line and keeps the space before it", () => {
  const value = mailFileText(quotedPrintableMail("one=\r\ntwo =  \r\nthree=20=\r\nfour \t=\t\nfive"), options);
  assert.equal(value.split("\n\n")[1], "onetwo three four \tfive");
});
