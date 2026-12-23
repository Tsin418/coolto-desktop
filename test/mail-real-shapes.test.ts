import assert from "node:assert/strict";
import test from "node:test";

import { calendarInviteText, parseCalendarInvites } from "../src/inbox-signals/calendar-invite.js";
import { mailFileText } from "../src/inbox-signals/mail-file-text.js";
import { carriesMail } from "../src/inbox-signals/mail-in-message.js";
import { namesCompany } from "../src/inbox-signals/mail-company.js";
import { OutlookInboxAdapter } from "../src/inbox-signals/outlook-inbox-adapter.js";

const eml = (type: string, ...body: string[]): Uint8Array => new TextEncoder().encode([
  "From: HR <hr@firm.example>", "Subject: Interview", "Date: Tue, 22 Dec 2026 21:30:00 -0800",
  `Content-Type: ${type}`, "", ...body,
].join("\r\n"));
const read = (type: string, ...body: string[]): string =>
  mailFileText(eml(type, ...body), { language: "en", deviceZone: "Asia/Shanghai" });

test("the address behind a link is kept, hidden text is not", () => {
  const text = read("text/html; charset=utf-8",
    '<div style="display:none;max-height:0">Offer inside!</div>', '<p>Please <a href="https://meet.example/j/1?a=1&amp;b=2">join here</a>.</p>',
    '<p><a href="https://meet.example/j/2">https://meet.example/j/2</a> <a href="mailto:hr@firm.example">write</a></p>');
  assert.match(text, /join here <https:\/\/meet\.example\/j\/1\?a=1&b=2>/u);
  assert.equal(text.split("https://meet.example/j/2").length, 2, "an address that is its own text stands there once");
  assert.doesNotMatch(text, /Offer inside/u);
  assert.match(read("text/html", '<div style="display:none">All there is</div>'), /All there is/u);
});

test("“this mail needs an HTML viewer” does not replace the mail", () => {
  const long = "Your interview for Data Analyst is on Wednesday at 9:00 in London. ".repeat(6);
  const text = read('multipart/alternative; boundary="b"', "--b", "Content-Type: text/plain", "", "This message requires an HTML viewer.",
    "--b", "Content-Type: text/html", "", `<p>${long}</p>`, "--b--");
  assert.match(text, /Data Analyst/u);
  assert.doesNotMatch(text, /HTML viewer/u);
});

test("the day the sender wrote on is shown when it differs from the day here", () => {
  assert.match(read("text/plain", "See you tomorrow at 5pm PT."), /Date: 2026-12-23 13:30 \(Asia\/Shanghai\), sender's time 2026-12-22 21:30/u);
});

test("an invitation attached as a plain file is read too", () => {
  const ics = ["BEGIN:VCALENDAR", "BEGIN:VEVENT", "SUMMARY:Interview", "DTSTART:20261228T060000Z", "END:VEVENT", "END:VCALENDAR"].join("\r\n");
  const text = read('multipart/mixed; boundary="b"', "--b", "Content-Type: text/plain", "", "See the file.", "--b",
    'Content-Type: application/octet-stream; name="invite.ics"', 'Content-Disposition: attachment; filename="invite.ics"', "", ics, "--b--");
  assert.match(text, /Start: 2026-12-28 14:00 \(Asia\/Shanghai\)/u);
});

test("an entry for whole days ends on its last day", () => {
  const invite = (end: string) => calendarInviteText(parseCalendarInvites(["BEGIN:VCALENDAR", "BEGIN:VEVENT",
    "DTSTART;VALUE=DATE:20261228", `DTEND;VALUE=DATE:${end}`, "END:VEVENT", "END:VCALENDAR"].join("\r\n")), "Asia/Shanghai");
  assert.doesNotMatch(invite("20261229"), /End/u);
  assert.match(invite("20261231"), /End: 2026-12-30/u);
});

test("Outlook: an entry for whole days shows no clock time", async () => {
  const original = globalThis.fetch;
  const common = { id: "m1", receivedDateTime: "2026-12-20T10:00:00Z", subject: "Assessment day",
    from: { emailAddress: { address: "hr@firm.example" } }, body: { contentType: "text", content: "See you" } };
  const list = "https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages/delta";
  globalThis.fetch = (async (input: string | URL | Request) => Response.json(String(input).includes("/delta")
    ? { value: [{ "@odata.type": "#microsoft.graph.eventMessageRequest", ...common }], "@odata.deltaLink": `${list}?$deltatoken=d` }
    : { ...common, meetingMessageType: "meetingRequest", isAllDay: true,
      startDateTime: { dateTime: "2026-12-28T00:00:00.0000000", timeZone: "UTC" },
      endDateTime: { dateTime: "2026-12-29T00:00:00.0000000", timeZone: "UTC" } })) as typeof fetch;
  try {
    const page = await new OutlookInboxAdapter().fetch({ cursor: null, maxResults: 10,
      connection: { id: "o", provider: "outlook", accountEmail: "me@mail.example", accessToken: async () => "t" } });
    assert.match(page.messages[0]!.bodyText, /Start: 2026-12-28$/mu);
    assert.doesNotMatch(page.messages[0]!.bodyText, /End|\d{2}:\d{2}/u);
  } finally { globalThis.fetch = original; }
});

test("a mail copied out of a mail site is known as a mail", () => {
  assert.equal(carriesMail("Interview\nInbox\n\nDana Reyes <dana@firm.example>\nTue, Dec 22, 2:06 PM (18 hours ago)\nto me\n\nHi, can we talk?"), true);
  assert.equal(carriesMail("面试安排\n发件人： HR<hr@firm.example>\n时   间：2026年12月22日 17:03 (星期二)\n收件人： 我\n\n您好"), true);
  assert.equal(carriesMail("请帮我写一封邮件给 dana@firm.example，时间定在周二"), false);
});

test("a company is found by the short name it uses, and not inside another word", () => {
  assert.equal(namesCompany(["蓝鲸互动邀请您参加面试"], "蓝鲸互动娱乐股份有限公司"), true);
  assert.equal(namesCompany(["感谢应聘麦田教育"], "麦田教育科技（北京）有限公司"), true);
  assert.equal(namesCompany(["Interview with Northwind Robotics"], "Northwind Robotics Inc."), true);
  assert.equal(namesCompany(["Please unbolt the door"], "Bolt"), false);
  assert.equal(namesCompany(["北京的公司"], "麦田教育科技（北京）有限公司"), false);
});
