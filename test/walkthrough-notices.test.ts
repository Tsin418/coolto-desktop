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
  assert.deepEqual(offer?.times.map((time) => time.theirs), ["14:00 CET (UTC+2)", "14:00 CET (UTC+1)"]);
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
  const said = offer?.times.map((time) => time.theirs).join(", ") ?? "";
  assert.match(said, /UTC\+5:30/u);
  assert.doesNotMatch(said, /\.5/u);
});
