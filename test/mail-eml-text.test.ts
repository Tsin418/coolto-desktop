import assert from "node:assert/strict";
import test from "node:test";

import { readCalendarInviteStarts } from "../src/inbox-signals/calendar-invite.js";
import { mailFileText } from "../src/inbox-signals/mail-file-text.js";
import { carriesMail } from "../src/inbox-signals/mail-in-message.js";

const crlf = (...lines: string[]): Buffer => Buffer.from(lines.join("\r\n"), "latin1");
const b64 = (value: string | Buffer): string => Buffer.from(value).toString("base64");
const text = (bytes: Uint8Array): string => mailFileText(bytes, { language: "zh", deviceZone: "Asia/Shanghai" });
const GB_SUBJECT = Buffer.from([0xc3, 0xe6, 0xca, 0xd4, 0xd1, 0xfb, 0xc7, 0xeb]); // 面试邀请

test("a Chinese HTML mail with GBK headers and quoted-printable becomes readable text", () => {
  const value = text(Buffer.concat([
    crlf("Received: from mx (1.2.3.4)", " by mail; Mon, 21 Dec 2026 02:00:05 +0000",
      `From: =?gb2312?B?${b64(Buffer.from([0xcd, 0xf5, 0xbe, 0xad, 0xc0, 0xed]))}?= <hr@xinghe.example>`,
      `Subject: =?gb2312?B?${b64(GB_SUBJECT.subarray(0, 4))}?=`, ` =?gb2312?B?${b64(GB_SUBJECT.subarray(4))}?=`,
      "Date: Mon, 21 Dec 2026 10:00:00 +0800", "MIME-Version: 1.0",
      "Content-Type: text/html; charset=gb2312", "Content-Transfer-Encoding: quoted-printable", "", ""),
    crlf("<p>=C3=E6=CA=D4=CA=B1=BC=E4=A3=BA12=D4=C228=C8=D5 14:=", "00</p><p>https://meeting.example/j/1?a=3D2</p>"),
  ]));
  assert.equal(value, [
    "发件人：王经理 <hr@xinghe.example>", "主题：面试邀请", "时间：2026-12-21 10:00 (Asia/Shanghai)", "",
    "面试时间：12月28日 14:00", "https://meeting.example/j/1?a=2",
  ].join("\n"));
});

const ICS = ["BEGIN:VCALENDAR", "METHOD:REQUEST", "BEGIN:VEVENT", "DTSTART;TZID=China Standard Time:20261228T140000",
  "DTEND;TZID=China Standard Time:20261228T150000", "SUMMARY:Interview", "END:VEVENT", "END:VCALENDAR"].join("\r\n");
const alternative = (boundary: string): string[] => [
  `Content-Type: multipart/alternative; boundary="${boundary}"`, "", `--${boundary}`,
  "Content-Type: text/plain; charset=utf-8", "", "Please join the interview.", `--${boundary}`,
  "Content-Type: text/html; charset=utf-8", "", "<b>Please join the interview.</b>", `--${boundary}`,
  "Content-Type: text/calendar; charset=utf-8; method=REQUEST", "Content-Transfer-Encoding: base64", "", b64(ICS),
  `--${boundary}--`, ""];

test("an invitation: one rendition of the text, the meeting time, no attachment content", () => {
  const value = text(crlf("From: hr@acme.example", "Subject: Interview", "Date: Mon, 21 Dec 2026 02:00:00 +0000",
    'Content-Type: multipart/mixed; boundary="outer=1"', "", "preamble", "--outer=1", ...alternative("inner"),
    "--outer=1", 'Content-Type: text/plain; name="notes.txt"', "Content-Disposition: attachment;", ' filename="notes.txt"', "",
    "ATTACHMENT", "--outer=1--"));
  assert.equal(value.match(/Please join the interview\./gu)?.length, 1);
  assert.doesNotMatch(value, /ATTACHMENT|preamble|<b>/u);
  assert.match(value, /日历邀请\n标题: Interview\n开始: 2026-12-28 14:00 \(Asia\/Shanghai\)/u);
  assert.deepEqual(readCalendarInviteStarts(value), ["2026-12-28T06:00:00.000Z"]);
});

test("a mail forwarded as an attachment is read with its own sender", () => {
  const value = text(crlf("From: me@example.com", "Subject: Fwd", 'Content-Type: multipart/mixed; boundary=b', "",
    "--b", "Content-Type: text/plain", "", "see attached", "--b", "Content-Type: message/rfc822", "Content-Disposition: attachment", "",
    "From: hr@acme.example", "Subject: Interview", ...alternative("n"), "--b--"));
  assert.match(value, /see attached[\s\S]*hr@acme\.example[\s\S]*Please join the interview\./u);
  assert.deepEqual(readCalendarInviteStarts(value), ["2026-12-28T06:00:00.000Z"]);
});

test("files that are not a mail, and mails without text, are refused with a reason", () => {
  assert.throws(() => text(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0])), /\.msg/u);
  assert.throws(() => text(Buffer.from("just some words\nwithout any header")), /不是邮件文件/u);
  assert.throws(() => text(crlf("From: a@b.c", "Subject: x", "Content-Type: image/png", "", "zzz")), /没有可以读取的文字/u);
});

test("a hostile file neither hangs nor nests without end", () => {
  const started = Date.now();
  const nested = Array.from({ length: 200 }, (_, index) => ["Content-Type: message/rfc822", "", `From: ${index}@x.y`]).flat();
  assert.ok((text(crlf("From: a@b.c", "Subject: x", ...nested, "", "deep")).match(/Forwarded message/gu)?.length ?? 0) < 20);
  assert.throws(() => text(crlf("From: a@b.c", "Subject: x", 'Content-Type: multipart/mixed; boundary="-"', "",
    ...Array(60_000).fill("---"), "Content-Type: text/plain", "", "end")), /没有可以读取的文字/u, "parts are limited");
  text(crlf("From: a@b.c", `Subject: ${"=?".repeat(50_000)}`, "", "body"));
  assert.ok(Date.now() - started < 3_000, `${Date.now() - started} ms`);
});

test("pasted mails are recognised by their header lines, ordinary messages are not", () => {
  assert.equal(carriesMail(text(crlf("From: a@b.c", "Subject: x", "Date: Mon, 21 Dec 2026 02:00:00 +0000", "", "Hello"))), true);
  assert.equal(carriesMail("帮我更新一下\n\n发件人：HR <hr@x.example>\n发送时间：2026年12月21日 10:00\n收件人：我\n主题：面试邀请\n\n您好"), true);
  assert.equal(carriesMail("From: HR <hr@x.example>\nSent: Monday\nTo: me\nSubject: Interview\n\nHi"), true);
  assert.equal(carriesMail("---------- Forwarded message ---------\nFrom: HR <hr@x.example>\nDate: Mon\nSubject: Hi\n\nHi"), true);
  assert.equal(carriesMail("岗位：后端开发\n时间：全职\n主题：分布式系统\n要求：熟悉 Go"), false);
  assert.equal(carriesMail("帮我把简历主题：改成蓝色"), false);
  assert.equal(carriesMail("根据下面这封邮件更新投递进度\n\n您好，邀请您参加面试"), false);
});
