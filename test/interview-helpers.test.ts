import assert from "node:assert/strict";
import test from "node:test";

import type { InterviewRound } from "../src/tracker/child-types.js";
import { interviewClashes } from "../src/tracker/interview-clash.js";
import { meetingAccess } from "../src/tracker/meeting-link.js";
import { emptyOffer, parseOffer, yearlySalary } from "../src/tracker/offer.js";

test("a pasted meeting invitation gives a link to open and a number to copy", () => {
  assert.deepEqual(meetingAccess("腾讯会议 https://meeting.tencent.com/dm/AbC123，会议号：123-456-789，密码 0000"),
    { url: "https://meeting.tencent.com/dm/AbC123", code: "123456789" });
  assert.deepEqual(meetingAccess("Zoom Meeting ID: 812 3456 7890"), { code: "81234567890" });
  assert.deepEqual(meetingAccess("https://zoom.us/j/81234567890?pwd=x"), { url: "https://zoom.us/j/81234567890?pwd=x" });
  assert.deepEqual(meetingAccess("杭州市西湖区文三路 100 号，电话 13800001111"), {}, "a phone number is no meeting number");
});

test("only a plain https link can be opened", () => {
  assert.deepEqual(meetingAccess("http://meeting.example.com/1"), {});
  assert.deepEqual(meetingAccess("https://user:pass@meeting.example.com/1"), {});
  assert.deepEqual(meetingAccess(null), {});
});

const round = (id: string, applicationId: string, scheduledAt: string | null, value: Partial<InterviewRound> = {}) =>
  ({ id, applicationId, scheduledAt, timezone: "UTC", durationMinutes: 60, status: "scheduled", ...value }) as InterviewRound;

test("interviews with other employers that overlap or follow within 30 minutes are named", () => {
  const all = [
    round("overlap", "b", "2026-12-28T06:30:00.000Z"), round("tight", "c", "2026-12-28T07:20:00.000Z"),
    round("fine", "d", "2026-12-28T07:30:00.000Z"), round("before", "e", "2026-12-28T05:00:00.000Z", { durationMinutes: 45 }),
    round("same", "a", "2026-12-28T06:00:00.000Z"), round("off", "f", "2026-12-28T06:00:00.000Z", { status: "canceled" }),
    round("open", "g", null),
  ];
  const found = interviewClashes({ applicationId: "a", scheduledAt: "2026-12-28T06:00:00.000Z", durationMinutes: 60 }, all);
  assert.deepEqual(found.map(({ interview, overlaps }) => [interview.id, overlaps]),
    [["overlap", true], ["tight", false], ["before", false]]);
  assert.deepEqual(interviewClashes({ applicationId: "a", scheduledAt: null }, all), []);
});

test("offers: the yearly amount, and what cannot be one is refused", () => {
  const offer = { ...emptyOffer(), salary: 30_000 };
  assert.equal(yearlySalary(offer), 360_000);
  assert.equal(yearlySalary({ ...offer, salaryMonths: 15.5 }), 465_000);
  assert.equal(yearlySalary({ ...offer, salary: 500_000, salaryPeriod: "year", salaryMonths: 13 }), 500_000);
  assert.equal(yearlySalary(emptyOffer()), undefined);
  assert.deepEqual(parseOffer({ ...offer, city: " 杭州 ", note: " " }), { ...offer, city: "杭州" });
  for (const wrong of [{ salary: -1 }, { salary: "3w" }, { currency: "BTC" }, { salaryPeriod: "week" }, { replyBy: "2027-02-30" },
    { decision: "maybe" }, { salaryMonths: 100 }, { extra: 1 }]) {
    assert.throws(() => parseOffer({ ...offer, ...wrong }), /./u, JSON.stringify(wrong));
  }
});

test("words right after a link are not part of it", () => {
  assert.deepEqual(meetingAccess("点击链接入会：https://meeting.tencent.com/dm/AbC123会议号：123-456-789"),
    { url: "https://meeting.tencent.com/dm/AbC123", code: "123456789" });
  assert.equal(meetingAccess("Join https://zoom.us/j/81234567890.").url, "https://zoom.us/j/81234567890");
  assert.equal(meetingAccess("https://meeting.dingtalk.com/j/abc！准时参加").url, "https://meeting.dingtalk.com/j/abc");
});

test("a whole invitation, pasted into one line, gives its link and its number", () => {
  assert.deepEqual(meetingAccess("张三 邀请您参加腾讯会议 会议主题：一面 会议时间：2026/12/28 14:00-15:00 (GMT+08:00) 中国标准时间 - 北京  "
    + "点击链接入会，或添加至会议列表： https://meeting.tencent.com/dm/AbC123  #腾讯会议：123-456-789  复制该信息，打开手机腾讯会议即可参与"),
  { url: "https://meeting.tencent.com/dm/AbC123", code: "123456789" });
  assert.deepEqual(meetingAccess("Join Zoom Meeting https://us02web.zoom.us/j/81234567890?pwd=a1B2 Meeting ID: 812 3456 7890 Passcode: 123456"),
    { url: "https://us02web.zoom.us/j/81234567890?pwd=a1B2", code: "81234567890" });
});

test("a phone number, a date or a password is no meeting number", () => {
  for (const text of ["电话 021-6888-8888", "电话 400-820-8820", "HR 王女士 138 0000 1111", "Zoom 面试，联系电话 13800001111",
    "腾讯会议 2026-12-28 14:00", "Zoom 会议 密码：123456"]) assert.deepEqual(meetingAccess(text), {}, text);
  assert.equal(meetingAccess("腾讯会议 2026-12-28 14:00 会议号 123-456-789").code, "123456789");
  assert.equal(meetingAccess("会议号：123 456 789 14:00 开始").code, "123456789");
  assert.equal(meetingAccess("Teams 会议 ID: 412 345 678 90").code, "41234567890");
  assert.equal(meetingAccess("会议号 123456789，密码 1234").code, "123456789");
});
