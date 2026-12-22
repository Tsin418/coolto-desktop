import assert from "node:assert/strict";
import test from "node:test";

import { webmailMessageId } from "../src/inbox-signals/webmail-capture.js";
import { mailLoop, type WebmailPage } from "./support/inbox-loop-fixture.js";

// The page address carries the login session and the view a mail was opened from. Used as
// part of the mail's identity it turned one mail into several events and approval cards.
const TEXT = "收件箱 (12)\n收件箱\nhr@acme.com\n面试邀请\n3月10日 10:00\n昨天 10:00\n请于3月12日14:00参加面试。";
const input = {
  direction: "received" as const, directionEvidence: "收件箱",
  sender: "hr@acme.com", subject: "面试邀请",
  receivedAt: "2026-03-10T10:00:00+08:00", receivedAtEvidence: "3月10日 10:00",
  bodyText: "请于3月12日14:00参加面试。",
};
const read163 = (session: string, id: string) =>
  `https://mail.163.com/js6/main.jsp?sid=${session}&df=mail163_letter#module=read.ReadModule%7C` +
  encodeURIComponent(JSON.stringify({ area: "normal", isThread: false, viewType: "", id, fid: 1 }));

async function capturedEvents(urls: string[], overrides: Array<Partial<typeof input>> = []) {
  const page: WebmailPage = { url: "", text: TEXT };
  const loop = await mailLoop(undefined, page);
  const ids: string[] = [];
  for (const [index, url] of urls.entries()) {
    page.url = url;
    ids.push((await loop.controller.captureBrowser({ ...input, ...overrides[index] })).eventId);
  }
  assert.equal((await loop.harness.events.all(loop.taskId)).length, new Set(ids).size);
  return new Set(ids).size;
}

test("one mail opened in a new login session or from another view stays one event", async () => {
  assert.equal(await capturedEvents([
    "https://mail.163.com/js6/main.jsp?sid=SESSIONA#module=read.ReadModule",
    "https://mail.163.com/js6/main.jsp?sid=SESSIONB#module=read.ReadModule",
  ]), 1);
  assert.equal(await capturedEvents([
    read163("SESSIONA", "452:1tbiAQ+x"), read163("SESSIONB", "452:1tbiAQ+x"),
  ]), 1);
  assert.equal(await capturedEvents([
    "https://outlook.live.com/mail/0/inbox/id/AQQkADAw%2BATM0%3D",
    "https://outlook.live.com/mail/0/search/id/AQQkADAw%2BATM0%3D?nlp=1",
  ]), 1);
  assert.equal(await capturedEvents([
    "https://mail.qq.com/cgi-bin/frame_html?sid=AAAA&r=0.123&lang=zh",
    "https://mail.qq.com/cgi-bin/frame_html?sid=BBBB&r=0.987&lang=zh",
  ]), 1);
});

test("a changed unread counter or relative time next to the mail does not make it a new mail", async () => {
  const url = "https://mail.163.com/js6/main.jsp?sid=A#module=read.ReadModule";
  assert.equal(await capturedEvents([url, url], [
    { directionEvidence: "收件箱 (12)" }, { receivedAtEvidence: "昨天 10:00" },
  ]), 1);
});

test("two different mails stay two events", async () => {
  // Identical receipts for two applications in the same minute differ only by the mail id.
  assert.equal(await capturedEvents([read163("A", "452:1tbiAQ"), read163("A", "453:1tbiBR")]), 2);
  assert.equal(await capturedEvents([
    "https://outlook.live.com/mail/0/inbox/id/AQQkADAw001", "https://outlook.live.com/mail/0/inbox/id/AQQkADAw002",
  ]), 2);
  const url = "https://mail.163.com/js6/main.jsp?sid=A#module=read.ReadModule";
  // "昨天 10:00" quoted on two days: same words, different mails.
  assert.equal(await capturedEvents([url, url], [
    { receivedAtEvidence: "昨天 10:00" },
    { receivedAtEvidence: "昨天 10:00", receivedAt: "2026-03-11T10:00:00+08:00" },
  ]), 2);
  assert.equal(await capturedEvents([url, url], [{}, { bodyText: "3月12日14:00参加面试。" }]), 2);
});

test("the mail id is read from the address, never the login session", () => {
  const cases: Array<[string, string | null]> = [
    ["https://mail.163.com/js6/main.jsp?sid=SESSION#module=read.ReadModule", null],
    [read163("SESSION", "452:1tbiAQ+x"), "452:1tbiAQ+x"],
    ["https://mail.qq.com/cgi-bin/readmail?folderid=1&t=readmail&mailid=ZC3514-abc&sid=S", "ZC3514-abc"],
    ["https://outlook.live.com/mail/0/deeplink/read/x?ItemID=AAMk%3D&exvsurl=1", "AAMk="],
    ["https://mail.google.com/mail/u/0/#inbox/FMfcgzGxStqWdBBkqJvLzrkF", "FMfcgzGxStqWdBBkqJvLzrkF"],
    ["https://mail.google.com/mail/u/0/#search/from%3Ahr/FMfcgzGxStqWdBBkqJvLzrkF", "FMfcgzGxStqWdBBkqJvLzrkF"],
    ["https://mail.example/?folderid=3&fid=1&threadid=9", null],
    ["https://mail.example/%E0%A4%A?mid=7", null],
  ];
  for (const [url, expected] of cases) assert.equal(webmailMessageId(new URL(url)), expected, url);
});
