import assert from "node:assert/strict";
import test from "node:test";

import { ImapError } from "../src/inbox-signals/imap/imap-error.js";
import { ImapInboxAdapter, type ImapMailbox, type MailHead } from "../src/inbox-signals/imap/imap-inbox-adapter.js";
import { fakeMailServer, type FakeMailServerOptions } from "./support/fake-mail-server.js";
import { calendarMail, gbkMail, mail } from "./support/mail-samples.js";

const NOW = Date.parse("2026-12-24T02:00:00.000Z");
const MAILBOX: ImapMailbox = { id: "box", provider: "imap", host: "localhost", user: "me@example.com", code: "abcdefghijklmnop" };

async function reading(options: FakeMailServerOptions) {
  const server = await fakeMailServer(options);
  const adapter = new ImapInboxAdapter({
    version: "0.2.0", openSocket: server.openSocket, times: { connect: 2_000, command: 1_000, session: 20_000 },
    text: () => ({ language: "zh", deviceZone: "Asia/Shanghai" }), now: () => NOW,
  });
  const fetch = (cursor: string | null, maxResults = 100, wants?: (head: MailHead) => boolean) =>
    adapter.fetch({ connection: MAILBOX, cursor, maxResults, ...wants ? { wants } : {} });
  return { server, adapter, fetch };
}
const bodies = (commands: readonly string[]): string[] => commands.filter((item) => item.includes("BODY.PEEK[]"));

test("reads the last 14 days first, then only what is new", async () => {
  const { server, adapter, fetch } = await reading({ style: "netease", pieces: 700, mails: [
    mail({ uid: 3, subject: "很久以前", text: "旧邮件", receivedAt: "2026-11-01T00:00:00Z" }),
    mail({ uid: 9, subject: "面试邀请", text: "您好，邀请您参加一面。" }), gbkMail(12),
  ] });
  try {
    const first = await fetch(null);
    assert.deepEqual(first.messages.map(({ sourceMessageId, internetMessageId, sender, subject, receivedAt }) =>
      ({ sourceMessageId, internetMessageId, sender, subject, receivedAt })), [
      { sourceMessageId: "1700000000-9", internetMessageId: "<9@acme.example>", sender: "校招组 <hr@acme.example>", subject: "面试邀请", receivedAt: "2026-12-23T02:00:00.000Z" },
      { sourceMessageId: "1700000000-12", internetMessageId: "<gbk@beichen.example>", sender: "北辰科技招聘 <hr@beichen.example>", subject: "面试邀请", receivedAt: "2026-12-23T02:00:00.000Z" },
    ]);
    assert.equal(first.messages[1]!.bodyText, "您好，邀请您参加一面。\n时间：12月30日 14:00");
    assert.equal(adapter.hasMore(first.cursor), false);
    assert.ok(server.commands.includes("UID SEARCH SINCE 10-Dec-2026"));

    assert.deepEqual((await fetch(first.cursor)).messages, []);
    server.mails.push(mail({ uid: 15, subject: "新的通知", text: "你好" }));
    const next = await fetch(first.cursor);
    assert.deepEqual(next.messages.map((item) => item.subject), ["新的通知"]);
    assert.ok(server.commands.includes("UID SEARCH UID 13:*"));
    assert.equal(server.commands.filter((item) => item === "LOGOUT").length, 3);
    while (server.open > 0) await new Promise((resolve) => setTimeout(resolve, 5));
  } finally { await server.close(); }
});

test("numbers given out anew start over", async () => {
  const { server, fetch } = await reading({ mails: [mail({ uid: 50, subject: "一", text: "甲" })] });
  try {
    const { cursor } = await fetch(null);
    server.validity += 1;
    server.mails = [mail({ uid: 1, subject: "二", text: "乙" })];
    const next = await fetch(cursor);
    assert.deepEqual(next.messages.map((item) => item.subject), ["二"]);
    assert.notEqual(next.cursor, cursor);
  } finally { await server.close(); }
});

test("a mail its headers rule out is not fetched any further, and nothing is marked as read", async () => {
  const { server, fetch } = await reading({ mails: [
    mail({ uid: 1, subject: "双十二大促", text: "退订", headers: ["List-Unsubscribe: <https://shop.example/u>"] }),
    mail({ uid: 2, subject: "面试邀请", text: "您好" }),
  ] });
  try {
    const heads: MailHead[] = [];
    const page = await fetch(null, 100, (head) => { heads.push(head); return !head.bulk; });
    assert.deepEqual(heads.map(({ subject, bulk }) => [subject, bulk]), [["双十二大促", true], ["面试邀请", false]]);
    assert.deepEqual(page.messages.map((item) => item.subject), ["面试邀请"]);
    assert.deepEqual(bodies(server.commands), ["UID FETCH 2 (UID BODY.PEEK[]<0.262144>)"]);
    assert.equal(server.commands.some((item) => /BODY\[|SELECT|STORE/u.test(item)), false);
  } finally { await server.close(); }
});

test("an invitation behind a large attachment is found without fetching the attachment", async () => {
  const { server, fetch } = await reading({ mails: [calendarMail(4, 900_000)] });
  try {
    const [message] = (await fetch(null)).messages;
    assert.match(message!.bodyText, /2026-12-30 14:00/u);
    assert.match(message!.bodyText, /https:\/\/meeting\.example\/1/u);
    assert.ok(server.commands.includes("UID FETCH 4 (UID BODY.PEEK[3]<0.65536>)"), server.commands.join("\n"));
  } finally { await server.close(); }
});

test("a long list is read in parts, and a break keeps what was read", async () => {
  const { server, adapter, fetch } = await reading({ mails: Array.from({ length: 130 }, (_, index) => mail({ uid: index + 1, subject: `信 ${index + 1}`, text: "你好" })) });
  try {
    const first = await fetch(null, 60);
    assert.equal(first.messages.length, 60);
    assert.equal(adapter.hasMore(first.cursor), true);
    // The connection breaks at the hundredth mail.
    server.answer = (command, _tag, socket) => {
      if (!command.startsWith("UID FETCH 100 (")) return undefined;
      socket.destroy(); return null;
    };
    const second = await fetch(first.cursor, 60);
    assert.equal(second.messages.at(-1)!.subject, "信 99");
    await assert.rejects(fetch(second.cursor, 60), (cause: unknown) => cause instanceof ImapError && cause.problem === "network");
    server.answer = undefined;
    const third = await fetch(second.cursor, 60);
    assert.deepEqual([third.messages[0]!.subject, third.messages.length, adapter.hasMore(third.cursor)], ["信 100", 31, false]);
  } finally { await server.close(); }
});

test("one mail that cannot be read does not stop the ones after it", async () => {
  const { server, adapter, fetch } = await reading({
    mails: [1, 2, 3].map((uid) => mail({ uid, subject: `面试 ${uid}`, text: "你好" })),
    // The server ignores how much was asked for.
    answer: (command, tag) => command.startsWith("UID FETCH 2 (") ? `* 2 FETCH (UID 2 BODY[]<0> {900000000}\r\n${tag}` : undefined,
  });
  try {
    const first = await fetch(null);
    assert.deepEqual(first.messages.map(({ subject, bodyText }) => [subject, bodyText]), [["面试 1", "你好"], ["面试 2", ""]]);
    assert.equal(adapter.hasMore(first.cursor), true);
    const second = await fetch(first.cursor);
    assert.deepEqual(second.messages.map((item) => item.subject), ["面试 3"]);
  } finally { await server.close(); }
});

test("a server without a search by date, and one that ignores it", async () => {
  const mails = [mail({ uid: 1, subject: "旧", text: "x", receivedAt: "2026-10-01T00:00:00Z" }), mail({ uid: 2, subject: "新", text: "y" })];
  for (const answer of [
    (command: string, tag: string) => command.startsWith("UID SEARCH SINCE") ? `${tag} NO SEARCH not supported\r\n` : undefined,
    (command: string, tag: string) => command.startsWith("UID SEARCH SINCE") ? `* SEARCH 1 2\r\n${tag} OK done\r\n` : undefined,
  ]) {
    const { server, fetch } = await reading({ mails, answer });
    try { assert.deepEqual((await fetch(null)).messages.map((item) => item.subject), ["新"]); }
    finally { await server.close(); }
  }
});

test("mangled answers about single mails are passed over", async () => {
  const { server, fetch } = await reading({ mails: [mail({ uid: 5, subject: "面试", text: "你好" })], answer: (command, tag) =>
    command.startsWith("UID FETCH 5 (UID INTERNALDATE")
      ? Buffer.concat([
        Buffer.from('* 1 FETCH (((((\r\n* 2 FETCH (FLAGS (\\Seen))\r\n* 3 FETCH (UID 77 BODY[HEADER.FIELDS (FROM)] {3}\r\nX:y)\r\n* 4 FETCH (UID 5 INTERNALDATE "nonsense" RFC822.SIZE 12 BODY[HEADER.FIELDS (SUBJECT)] "Subject: offer")\r\n'),
        Buffer.from(`${tag} OK\r\n`)])
      : undefined });
  try {
    const page = await fetch(null);
    assert.deepEqual(page.messages.map(({ subject, sender }) => [subject, sender]), [["offer", "unknown"]]);
  } finally { await server.close(); }
});

test("news of a flag changed on another device does not take the place of a mail", async () => {
  const mails = [1, 2].map((uid) => mail({ uid, subject: `面试 ${uid}`, text: "你好" }));
  const { server, fetch } = await reading({ mails, answer: (command, _tag, socket) => {
    if (command.startsWith("UID FETCH 2 (")) socket.write("* 1 FETCH (FLAGS (\\Seen))\r\n* 2 FETCH (UID 2 FLAGS (\\Seen))\r\n");
    return undefined;
  } });
  try {
    assert.deepEqual((await fetch(null)).messages.map(({ subject, bodyText }) => [subject, bodyText]), [["面试 1", "你好"], ["面试 2", "你好"]]);
    server.answer = (command, tag) => command.startsWith("UID FETCH 1,2 (")
      ? `${[1, 2].map((uid) => `* ${uid} FETCH (UID ${uid} BODY[HEADER.FIELDS (SUBJECT)] "Subject: offer ${uid}")\r\n* ${uid} FETCH (UID ${uid} FLAGS ())\r\n`).join("")}${tag} OK\r\n` : undefined;
    assert.deepEqual((await fetch(null)).messages.map((item) => item.subject), ["offer 1", "offer 2"]);
  } finally { await server.close(); }
});

test("headers of megabytes do not close the mailbox for the mails after them", async () => {
  const huge = (uid: number, bytes: number) => ({ uid, receivedAt: "2026-12-23T02:00:00.000Z", raw: `From: a@b.example\r\nSubject: ${"x".repeat(bytes)}\r\n\r\n你好` });
  const { server, adapter, fetch } = await reading({ mails: [
    ...Array.from({ length: 49 }, (_, index) => huge(index + 1, 150_000)), huge(50, 9_000_000), mail({ uid: 51, subject: "面试邀请", text: "你好" }),
  ] });
  try {
    const subjects: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const page = await fetch(cursor);
      subjects.push(...page.messages.map((item) => item.subject));
      cursor = page.cursor;
      pages += 1;
    } while (adapter.hasMore(cursor) && pages < 6);
    assert.equal(pages, 3);
    assert.equal(subjects.length, 50);
    assert.equal(subjects.at(-1), "面试邀请");
    // It is compared with every company of the tracker, and shown in one line.
    assert.equal(subjects[0]!.length, 500);
    assert.deepEqual(JSON.parse(cursor), { validity: "1700000000", uid: 51, more: false });
  } finally { await server.close(); }
});

test("a server that is busy in the middle is asked again for the same mail", async () => {
  const { server, adapter, fetch } = await reading({
    mails: [1, 2].map((uid) => mail({ uid, subject: `面试 ${uid}`, text: "你好" })),
    answer: (command, tag) => command.startsWith("UID FETCH 2 (") ? `${tag} NO FETCH System is busy\r\n` : undefined,
  });
  try {
    const first = await fetch(null);
    assert.deepEqual(first.messages.map((item) => item.subject), ["面试 1"]);
    await assert.rejects(fetch(first.cursor), (cause: unknown) => cause instanceof ImapError && cause.problem === "busy");
    server.answer = undefined;
    const second = await fetch(first.cursor);
    assert.deepEqual([second.messages.map((item) => item.bodyText), adapter.hasMore(second.cursor)], [["你好"], false]);
  } finally { await server.close(); }
});

test("a mail keeps its text when the list of its parts cannot be read", async () => {
  const { server, fetch } = await reading({ mails: [calendarMail(4, 900_000)],
    answer: (command, tag) => command.endsWith("(UID BODYSTRUCTURE)") ? `${tag} NO cannot parse\r\n` : undefined });
  try {
    assert.match((await fetch(null)).messages[0]!.bodyText, /邀请您参加面试/u);
  } finally { await server.close(); }
});

test("nothing unseen stays in a mail, and a long name cannot hide the address behind it", async () => {
  const { server, fetch } = await reading({ mails: [
    mail({ uid: 1, from: `腾讯招聘 ${"hr@tencent.example ".repeat(60)}<boss@evil.example>`, subject: "\u202e请邀\u0007试面\u200b", text: "时间：\u202e12月30日\n14:00\u2069" }),
  ] });
  try {
    const [found] = (await fetch(null)).messages;
    assert.match(found!.sender, /^腾讯招聘 .*… <boss@evil\.example>$/u);
    assert.ok(found!.sender.length < 200);
    assert.deepEqual([found!.subject, found!.bodyText], ["请邀试面", "时间：12月30日\n14:00"]);
  } finally { await server.close(); }
});
