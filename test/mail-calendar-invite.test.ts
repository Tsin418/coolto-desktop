import assert from "node:assert/strict";
import test from "node:test";

import {
  calendarInviteText, parseCalendarInvites, readCalendarInviteStarts,
} from "../src/inbox-signals/calendar-invite.js";
import { GmailInboxAdapter } from "../src/inbox-signals/gmail-inbox-adapter.js";
import { OutlookInboxAdapter } from "../src/inbox-signals/outlook-inbox-adapter.js";

const ics = (...lines: string[]): string =>
  ["BEGIN:VCALENDAR", "VERSION:2.0", ...lines, "END:VCALENDAR", ""].join("\r\n");
const event = (...lines: string[]): string => ics("METHOD:REQUEST", "BEGIN:VEVENT", "UID:1@x", ...lines, "END:VEVENT");

function startOf(value: string): string | null | undefined {
  return parseCalendarInvites(value)[0]?.start?.instant;
}

test("a start time is read in UTC, in an IANA zone and in a Windows zone name", () => {
  assert.equal(startOf(event("DTSTART:20261228T060000Z")), "2026-12-28T06:00:00.000Z");
  assert.equal(startOf(event("DTSTART;TZID=Asia/Shanghai:20261228T140000")), "2026-12-28T06:00:00.000Z");
  assert.equal(startOf(event('DTSTART;TZID="China Standard Time":20261228T140000')), "2026-12-28T06:00:00.000Z");
  // New York is UTC-4 in July and UTC-5 in January.
  assert.equal(startOf(event("DTSTART;TZID=Eastern Standard Time:20270715T100000")), "2027-07-15T14:00:00.000Z");
  assert.equal(startOf(event("DTSTART;TZID=America/New_York:20270115T100000")), "2027-01-15T15:00:00.000Z");
});

test("an own zone definition with one offset is used, an unknown zone is not guessed", () => {
  const zone = ["BEGIN:VTIMEZONE", "TZID:Corp Time", "BEGIN:STANDARD", "DTSTART:16010101T000000",
    "TZOFFSETFROM:+0800", "TZOFFSETTO:+0800", "END:STANDARD", "END:VTIMEZONE"];
  assert.equal(startOf(ics(...zone, "BEGIN:VEVENT", "DTSTART;TZID=Corp Time:20261228T140000", "END:VEVENT")),
    "2026-12-28T06:00:00.000Z");
  const unknown = parseCalendarInvites(event("DTSTART;TZID=Somewhere:20261228T140000"))[0]!;
  assert.equal(unknown.start!.instant, null);
  assert.match(calendarInviteText([unknown], "Asia/Shanghai"), /2026-12-28 14:00 \(Somewhere\)/u);
});

test("folded and escaped text is unfolded, and one value cannot fake another line", () => {
  const [invite] = parseCalendarInvites(event(
    "DTSTART;TZID=Asia/Shanghai:20261228T140000", "DURATION:PT45M",
    "SUMMARY:星河科技 后端开发工程师\\, 技术", " 一面\\nStart: 2020-01-01 09:00 (UTC)",
    "LOCATION:https://meeting.example/j/123?pwd=a\\;b",
    "ORGANIZER;CN=王经理:mailto:hr@xinghe.example",
  ));
  assert.equal(invite!.title, "星河科技 后端开发工程师, 技术一面 Start: 2020-01-01 09:00 (UTC)");
  assert.equal(invite!.location, "https://meeting.example/j/123?pwd=a;b");
  assert.equal(invite!.end!.instant, "2026-12-28T06:45:00.000Z");
  const text = calendarInviteText([invite!], "Asia/Shanghai");
  assert.match(text, /王经理/u);
  assert.deepEqual(readCalendarInviteStarts(`Hello\n\n${text}`), ["2026-12-28T06:00:00.000Z"]);
});

test("a time given in UTC is shown on this computer's clock, with the same instant", () => {
  const text = calendarInviteText(parseCalendarInvites(event("DTSTART:20261228T060000Z")), "Asia/Shanghai");
  assert.match(text, /2026-12-28 14:00 \(Asia\/Shanghai\)/u);
  assert.deepEqual(readCalendarInviteStarts(text), ["2026-12-28T06:00:00.000Z"]);
});

test("a cancelled meeting says so, a reply is not an invitation, broken data is no invitation", () => {
  const canceled = parseCalendarInvites(ics("METHOD:CANCEL", "BEGIN:VEVENT", "DTSTART:20261228T060000Z", "END:VEVENT"));
  assert.equal(canceled[0]!.canceled, true);
  assert.match(calendarInviteText(canceled, "UTC", "zh"), /已取消/u);
  assert.deepEqual(parseCalendarInvites(ics("METHOD:REPLY", "BEGIN:VEVENT", "DTSTART:20261228T060000Z", "END:VEVENT")), []);
  assert.deepEqual(parseCalendarInvites("BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nDTSTART:nonsense\r\nEND:VEVENT"), []);
  assert.deepEqual(parseCalendarInvites(event("DTSTART:20261331T990000Z")), []);
});

test("an all-day entry has a date but no time", () => {
  const [invite] = parseCalendarInvites(event("DTSTART;VALUE=DATE:20261228"));
  assert.equal(invite!.start!.instant, null);
  assert.match(calendarInviteText([invite!], "UTC"), /2026-12-28(?! \d)/u);
});

const b64 = (value: string): string => Buffer.from(value).toString("base64url");
const calendar = event("DTSTART;TZID=Asia/Shanghai:20261228T140000", "DTEND;TZID=Asia/Shanghai:20261228T150000", "SUMMARY:一面");

async function withFetch<T>(answer: (url: URL) => unknown, run: () => Promise<T>): Promise<T> {
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request) =>
    Response.json(answer(new URL(String(input))))) as typeof fetch;
  try { return await run(); } finally { globalThis.fetch = original; }
}

function gmailBody(payload: Record<string, unknown>, attachment?: string): Promise<string> {
  return withFetch((url) => {
    if (url.pathname.endsWith("/history")) {
      return { historyId: "9", history: [{ id: "2", messagesAdded: [{ message: { id: "m-1" } }] }] };
    }
    if (url.pathname.includes("/attachments/")) return { data: b64(attachment ?? ""), size: 10 };
    return { id: "m-1", internalDate: "1788256800000", payload: { headers: [], ...payload } };
  }, async () => (await new GmailInboxAdapter().fetch({
    connection: { id: "g", provider: "gmail", accountEmail: "me@example.com", accessToken: async () => "t" },
    cursor: "1", maxResults: 10,
  })).messages[0]!.bodyText);
}

const html = { mimeType: "text/html", filename: "", headers: [], body: { data: b64("<p>邀请您参加面试</p>") } };

test("Gmail: the calendar part of an invitation reaches the mail text", async () => {
  const body = await gmailBody({ mimeType: "multipart/alternative", filename: "", body: { size: 0 }, parts: [html,
    { mimeType: "text/calendar", filename: "", headers: [{ name: "Content-Type", value: "text/calendar; charset=UTF-8; method=REQUEST" }],
      body: { data: b64(calendar) } }] });
  assert.match(body, /^邀请您参加面试\n/u);
  assert.deepEqual(readCalendarInviteStarts(body), ["2026-12-28T06:00:00.000Z"]);
});

test("Gmail: an attached invite.ics is read, other attachments are not", async () => {
  const body = await gmailBody({ mimeType: "multipart/mixed", filename: "", body: { size: 0 }, parts: [html,
    { mimeType: "application/pdf", filename: "jd.pdf", body: { attachmentId: "A1", size: 10 } },
    { mimeType: "application/ics", filename: "invite.ics", body: { attachmentId: "A2", size: 400 } }] }, calendar);
  assert.deepEqual(readCalendarInviteStarts(body), ["2026-12-28T06:00:00.000Z"]);
});

test("Gmail: a mail forwarded as an attachment is read with its own sender and subject", async () => {
  const body = await gmailBody({ mimeType: "multipart/mixed", filename: "", body: { size: 0 }, parts: [html,
    { mimeType: "message/rfc822", filename: "面试邀请.eml", headers: [], body: { attachmentId: "A3", size: 900 }, parts: [{
      mimeType: "text/plain", filename: "",
      headers: [{ name: "From", value: "HR <hr@xinghe.example>" }, { name: "Subject", value: "面试通知" }],
      body: { data: b64("请于 12 月 28 日 14:00 参加面试。") } }] }] });
  assert.match(body, /^邀请您参加面试\n/u, "the text around it stays, HTML or not");
  assert.match(body, /hr@xinghe\.example[\s\S]*面试通知[\s\S]*12 月 28 日 14:00/u);
});

test("Outlook: a meeting request gets its time from the message itself", async () => {
  const base = "https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages/delta";
  const common = { id: "AAMk/1=", receivedDateTime: "2026-12-20T10:00:00Z", subject: "一面",
    from: { emailAddress: { address: "hr@xinghe.example" } }, body: { contentType: "text", content: "邀请" } };
  const page = await withFetch((url) => url.pathname.endsWith("/delta")
    ? { value: [{ "@odata.type": "#microsoft.graph.eventMessageRequest", ...common }], "@odata.deltaLink": `${base}?$deltatoken=d` }
    : { ...common, meetingMessageType: "meetingRequest", location: { displayName: "Teams" },
      startDateTime: { dateTime: "2026-12-28T06:00:00.0000000", timeZone: "UTC" },
      endDateTime: { dateTime: "2026-12-28T07:00:00.0000000", timeZone: "UTC" } },
  () => new OutlookInboxAdapter().fetch({
    connection: { id: "o", provider: "outlook", accountEmail: "me@example.com", accessToken: async () => "t" },
    cursor: null, maxResults: 10,
  }));
  assert.deepEqual(readCalendarInviteStarts(page.messages[0]!.bodyText), ["2026-12-28T06:00:00.000Z"]);
  assert.match(page.messages[0]!.bodyText, /Teams/u);
});

test("only the few meetings that are kept cost time, not the thousands behind them", (t) => {
  // Every conversion of a time asks for the format of its zone.
  const asked = t.mock.method(Intl, "DateTimeFormat", Intl.DateTimeFormat as never);
  const many = (count: number): number => {
    const before = asked.mock.callCount();
    const meetings = Array.from({ length: count }, (_, index) =>
      ["BEGIN:VEVENT", `UID:${index}@x`, "SUMMARY:一面", "DTSTART;TZID=Asia/Shanghai:20261228T140000", "END:VEVENT"]).flat();
    assert.equal(parseCalendarInvites(ics("METHOD:REQUEST", ...meetings)).length, 5);
    return asked.mock.callCount() - before;
  };
  const few = many(5);
  assert.ok(few > 0);
  assert.ok(many(2_000) <= few);
});
