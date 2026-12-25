import assert from "node:assert/strict";
import test from "node:test";

import { noticeDuration } from "../src/inbox-signals/notice-duration.js";
import { noticeKind, noticeSentences } from "../src/inbox-signals/notice-kind.js";
import { readSlotOffer } from "../src/inbox-signals/notice-slots.js";

const kind = (text: string) => noticeKind(noticeSentences(text), false);

test("usual English refusals are not taken for a receipt", () => {
  for (const news of [
    "Unfortunately your application has been unsuccessful.",
    "Unfortunately we will not be taking your application further.",
    "We won’t be moving forward with your application.",
    "We will not be progressing your application.",
    "You have not been successful on this occasion.",
    "We are not able to offer you the position.",
    "The position has now been filled.",
  ]) assert.equal(kind(`Thank you for your application. ${news}`), "rejected", news);
  for (const other of [
    "Unsuccessful applicants will not be contacted.",
    "If you have not been successful you will hear from us by March.",
    "We will not be taking applications after Friday.",
    "We will not be moving offices.",
  ]) assert.equal(kind(`Thank you for your application. ${other}`), "confirmed", other);
});

test("the length stays with an interview on a date written with commas", () => {
  assert.equal(noticeDuration("We'd like to invite you to an interview on Tuesday, March 16, 2027 at 10:00 AM PT (45 minutes)."), 45);
  assert.equal(noticeDuration("Your interview is on March 16, 2027 at 10:00 (45 minutes)."), 45);
});

test("each of the two times one written time can be says which offset it takes", () => {
  const offer = readSlotOffer("Your interview with Contoso is on 31 March 2027 at 14:00 CET.",
    { now: Date.parse("2027-03-20T09:00:00Z"), deviceZone: "Europe/London" });
  assert.deepEqual(offer?.times.map((time) => `${time.theirs} ${time.offset}`), ["14:00 CET UTC+2", "14:00 CET UTC+1"]);
});

test("a receipt that says what may still happen is no refusal", () => {
  for (const other of [
    "Should your application be unsuccessful we will keep your details on file for six months.",
    "If you have not heard from us within two weeks, please assume your application has been unsuccessful.",
    "Please assume that your application has been unsuccessful once four weeks have passed.",
    "The vacancy stays open until the position has been filled.",
    "Once the position has been filled we will write to everybody.",
    "In the event your application is not successful, you may apply again in spring.",
    "We may close the role early, and your application could be unsuccessful for that reason alone.",
  ]) assert.equal(kind(`Thank you for your application. ${other}`), "confirmed", other);
  // A long look at it takes nothing back.
  for (const news of [
    "After careful consideration, we won't be moving forward with your application.",
    "Having considered your application carefully, we regret to inform you that the position has now been filled.",
    "Once again, thank you. Your application was not successful on this occasion.",
  ]) assert.equal(kind(`Thank you for your application. ${news}`), "rejected", news);
});

test("an offset of half an hour is written as a clock shows it", () => {
  const offer = readSlotOffer("Could you do one of these times for your interview? 5 January 2027 at 14:00 IST or 6 January 2027 at 15:00 IST",
    { now: Date.parse("2026-12-25T09:00:00Z"), deviceZone: "Europe/London" });
  const said = offer?.times.map((time) => time.offset).join(", ") ?? "";
  assert.match(said, /UTC\+5:30/u);
  assert.doesNotMatch(said, /\.5/u);
});

test("what a receipt says about answers and rules is no refusal", () => {
  for (const other of [
    "Unfortunately, due to volume we cannot provide individual feedback to every candidate.",
    "Unfortunately we are not able to reply to every applicant individually.",
    "No news by February means that you have not been selected.",
    "We're not able to offer visa sponsorship for this role.",
    "We won't be proceeding with applications that miss the deadline.",
  ]) assert.equal(kind(`Thank you for your application. ${other}`), "confirmed", other);
  for (const text of [
    "您好，您投递的后台开发岗位简历已收到。如两周内未收到通知，则视为未通过本次筛选。",
    "感谢投递星河科技！由于简历较多，未通过筛选的同学不再另行通知。",
    "感谢您的申请。遗憾的是我们无法逐一回复每位候选人，请留意后续邮件。",
  ]) assert.equal(kind(text), "confirmed", text);
});

test("refusals in many voices are read, also one that starts with the review", () => {
  for (const news of [
    "After reviewing your application, we have determined that we are not able to move you forward in the process.",
    "While your background is impressive, we have chosen to pursue candidates whose experience more closely matches our needs.",
    "We have selected other applicants whose profiles were a closer fit.",
    "I'm afraid we will not be offering you the position.",
    "You haven't been selected for interview.",
    "We've decided to go with another candidate.",
    "We've chosen not to move forward with your application at this stage.",
  ]) assert.equal(kind(`Thank you for your application. ${news}`), "rejected", news);
  for (const text of ["感谢投递，您暂时不符合该岗位要求，祝您早日找到心仪工作。", "感谢应聘云帆网络。经过慎重考虑，我们决定不再推进您的流程。"]) assert.equal(kind(text), "rejected", text);
});

test("an invitation that mentions another role or a rule stays an invitation", () => {
  const read = (text: string) => noticeKind(noticeSentences(text), true);
  assert.equal(read("The previous role has been filled, but we would love to invite you to interview for another one on 5 January 2027 at 10:00."), "invited");
  assert.equal(kind("Please complete the online assessment by 3 January 2027. We won't proceed without it."), "assessment");
});

test("a list or a second clock below GMT is no offset", () => {
  const times = (...lines: string[]) => readSlotOffer(["We'd like to invite you to an interview. Please choose one of these times:", ...lines].join("\n"),
    { now: Date.parse("2026-12-25T09:00:00Z"), deviceZone: "Asia/Shanghai" })?.times.map((time) => new Date(time.instant).toISOString().slice(0, 16));
  const both = ["2027-01-05T10:00", "2027-01-06T15:00"];
  assert.deepEqual(times("- 5 January 2027, 10:00 GMT", "- 6 January 2027, 15:00 GMT"), both);
  assert.deepEqual(times("5 January 2027, 10:00 GMT - 11:00 GMT", "6 January 2027, 15:00 GMT - 16:00 GMT"), both);
  assert.deepEqual(times("5 January 2027, 10:00 GMT-5", "6 January 2027, 15:00 (GMT -05:00)"), ["2027-01-05T15:00", "2027-01-06T20:00"]);
  assert.deepEqual(times("5 January 2027, 10:00 ACDT", "6 January 2027, 15:00 AWST"), ["2027-01-04T23:30", "2027-01-06T07:00"]);
});

test("half an hour is thirty minutes", () => {
  assert.equal(noticeDuration("The session runs for half an hour."), 30);
  assert.equal(noticeDuration("The interview lasts an hour and a half."), 90);
  assert.equal(noticeDuration("The interview lasts an hour."), 60);
});

test("what would happen without a paper or an answer is no refusal", () => {
  for (const ask of [
    "We are unable to offer you the position without proof of your right to work, so please upload it.",
    "Please reply today, otherwise we will not be taking your application any further.",
    "We cannot move your application forward unless you upload your transcript.",
  ]) assert.notEqual(kind(`Thank you for your application to Contoso. ${ask}`), "rejected", ask);
});

test("what follows the date does not hide how long the interview takes", () => {
  assert.equal(noticeDuration("Your 45-minute interview is on June 16, please join 10 minutes early. It starts at 14:00."), 45);
  assert.equal(noticeDuration("Please allow 1 hour for your interview on Friday, arriving 15 minutes early."), 60);
  assert.equal(noticeDuration("Your 30 minute interview is booked for Monday, within the next week."), 30);
  assert.equal(noticeDuration("Your interview is on Tuesday, January 5, 2027 at 2:00 PM and takes 45 minutes."), 45);
});
