import assert from "node:assert/strict";
import test from "node:test";

import { freeSlots } from "../src/reply/reply-slots.js";
import { checkMailTime } from "../src/inbox-signals/mail-time-check.js";
import { noticeDialog, NOW, ZONE } from "./support/notice-tracker.js";
import { reading } from "./support/notice-slot-reading.js";
import { UNSEEN } from "./support/notice-slot-unseen.js";

for (const [text, want] of UNSEEN) {
  test(`${want.split(" ")[0]}: ${text.replace(/\n/gu, " / ")}`, () => assert.equal(reading(text), want));
}

test("clocks written close together are all read, or none", () => {
  const cases: [string, string][] = [
    ["北辰科技面试12月29日上午9-11点", "settled 2026-12-29T09:00/120"],
    ["北辰科技面试12月29日下午2-4点", "settled 2026-12-29T14:00/120"],
    ["北辰科技面试12月29日下午3、4点", "none"],
    ["Northwind interview on Dec 29, 10 or 11am", "pick 2026-12-29T10:00, 2026-12-29T11:00"],
    ["Northwind interview on Dec 29, 10, 11 or 2pm", "pick 2026-12-29T10:00, 2026-12-29T11:00, 2026-12-29T14:00"],
    ["Northwind interview on Jan 5, 2pm", "settled 2027-01-05T14:00"],
  ];
  for (const [text, want] of cases) assert.equal(reading(text), want, text);
});

test("GMT in summer and BST in winter are two times, and a bare offset is told on this clock", () => {
  const summer = "which zone: pick 2027-06-08T17:00, 2027-06-08T18:00";
  assert.equal(reading("Northwind interview on 8 June 2027 at 10am GMT"), summer);
  assert.equal(reading("Northwind interview on 8 June 2027 at 10am BST"), "settled 2027-06-08T17:00");
  assert.equal(reading("Northwind interview on 5 January 2027 at 10am GMT"), "settled 2027-01-05T18:00");
  assert.equal(reading("Northwind interview on 5 January 2027 at 10am GMT+2"), "settled 2027-01-05T16:00");
});

test("a time told once per zone is one time, and a zone in brackets is that of its own time only", () => {
  const cases: [string, string][] = [
    ["北辰科技面试：1月5日15:00（纽约时间02:00）", "settled 2027-01-05T15:00"],
    ["北辰科技面试：北京时间1月5日15:00，伦敦时间07:00", "settled 2027-01-05T15:00"],
    ["北辰科技面试：北京时间1月5日15:00，伦敦时间08:00", "none"],
    ["北辰科技面试 伦敦时间 1月5日 15:00 或 1月6日 15:00", "pick 2027-01-05T23:00, 2027-01-06T23:00"],
    ["北辰科技面试 1月5日 15:00 或 1月6日 15:00（伦敦时间）", "pick 2027-01-05T23:00, 2027-01-06T23:00"],
    ["Northwind interview: Jan 5 at 3pm (London time) or Jan 6 at 3pm (Beijing time)?", "pick 2027-01-05T23:00, 2027-01-06T15:00"],
    ["Northwind interview: Jan 5 at 3pm (10am ET)", "none"],
  ];
  for (const [text, want] of cases) assert.equal(reading(text), want, text);
});

test("a called-off interview with a new choice is not saved as called off", async () => {
  const { notices, apply, interview, interviews } = await noticeDialog();
  const saved = await apply("云帆科技", "后端开发工程师", "interviewing");
  await interview(saved.id, "2027-01-05T14:00");
  const text = "云帆科技：由于面试官出差，原1月5日14:00的面试取消，新的时间请从1月7日10:00、1月8日14:00里挑一个";
  const view = await notices.check({ text });
  assert.equal(view.recognized, false);
  assert.deepEqual(view.choose?.options.map((item) => item.at), ["2027-01-07T10:00", "2027-01-08T14:00"]);
  const picked = await notices.check({ text, manual: { as: "interview", at: "2027-01-08T14:00" } });
  assert.ok(picked.recognized && picked.update);
  assert.equal(picked.callOff?.why, "only", "the old one is ticked to be called off");
  await notices.save(picked.update.id);
  const list = await interviews.list(saved.id);
  assert.deepEqual(list.map((item) => [item.status, item.scheduledAt]).sort(),
    [["canceled", "2027-01-05T06:00:00.000Z"], ["scheduled", "2027-01-08T06:00:00.000Z"]]);
});

test("a time picked for a company with an interview ahead asks which one it is, instead of giving up", async () => {
  const { notices, apply, interview, interviews } = await noticeDialog();
  const saved = await apply("云帆科技", "后端开发工程师", "interviewing");
  await interview(saved.id, "2026-12-28T10:00");
  for (const text of ["云帆科技：二面安排在1月5日10:00或1月6日10:00，您看哪个方便？", "云帆科技：您的面试时间待定，确定后通知您。"]) {
    const manual = { as: "interview" as const, at: "2027-01-06T10:00" };
    const view = await notices.check({ text, manual });
    assert.ok(view.recognized, text);
    const update = view.update ?? await notices.check({ text, manual, round: "new" }).then((next) => next.recognized ? next.update : null);
    assert.ok(update, text);
  }
  assert.equal((await interviews.list(saved.id)).length, 1, "only looked at");
});

test("a time that was offset from GMT says that it was converted", async () => {
  const { notices, apply } = await noticeDialog();
  await apply("Northwind");
  const view = await notices.check({ text: "Your interview with Northwind is on 5 January 2027 at 10:00 (GMT+2)." });
  assert.ok(view.recognized && view.update);
  assert.equal(view.update.facts.find((item) => item.label === "时间")?.value, "2027-01-05 16:00");
  assert.ok(view.update.warnings.some((item) => item.includes("已换算成你电脑的时间")));
});

test("the told length counts for clashes and is saved; none is made up", async () => {
  const { notices, apply, interview, interviews } = await noticeDialog();
  const [saved, second, other] = [await apply("Northwind"), await apply("云帆科技"), await apply("星河科技", "数据分析师", "interviewing")];
  await interview(other.id, "2026-12-29T14:00");
  const text = "Northwind interview (90 minutes). Which works for you: Dec 29 12:15 PM or Dec 30 3:30 PM?";
  const open = await notices.check({ text });
  assert.deepEqual(open.recognized ? [] : open.choose?.options.map((item) => [item.at, item.minutes, item.clash?.company]),
    [["2026-12-29T12:15", 90, "星河科技"], ["2026-12-30T15:30", 90, undefined]]);
  const pick = async (words: string, at: string, id = saved.id) => {
    const view = await notices.check({ text: words, manual: { as: "interview", at } });
    assert.ok(view.recognized && view.update);
    await notices.save(view.update.id);
    return (await interviews.list(id))[0]!.durationMinutes;
  };
  assert.equal(await pick(text, "2026-12-30T15:30"), 90);
  assert.equal(await pick("云帆科技：1月5日10:00或1月6日10:00面试，您看哪个方便？", "2027-01-06T10:00", second.id), null);
});

test("a time of the same application is what moves, no clash", async () => {
  const { notices, apply, interview } = await noticeDialog();
  const saved = await apply("云帆科技", "后端开发工程师", "interviewing");
  await interview(saved.id, "2026-12-29T14:00");
  const view = await notices.check({ text: "云帆科技：面试想调一下，12月29日14:30或12月30日10:00，您看哪个方便？" });
  assert.deepEqual(view.choose?.options.map((item) => [item.at, item.clash]), [["2026-12-29T14:30", undefined], ["2026-12-30T10:00", undefined]]);
});

test("a short span without a whole hour, or one that has begun, still gives a time", async () => {
  const { notices, apply } = await noticeDialog();
  await apply("云帆科技");
  const at = async (text: string) => (await notices.check({ text })).choose?.options.map((item) => item.at);
  assert.deepEqual(await at("云帆科技：明天下午2点半到4点之间您什么时候方便面试？"), ["2026-12-25T15:00"]);
  assert.deepEqual(await at("云帆科技：明天下午2点半到3点半之间您什么时候方便面试？"), ["2026-12-25T14:30"]);
  assert.deepEqual(await at("云帆科技：今天上午9点到12点您什么时候方便面试？"), ["2026-12-24T11:00"]);
});

test("the assistant's own save says too that a pencilled-in time is not settled", () => {
  const check = (source: string) => checkMailTime({
    source, quote: "12月29日14:00", instant: Date.parse("2026-12-29T06:00:00Z"), day: "2026-12-29",
    timezone: ZONE, deviceZone: ZONE, now: NOW, kind: "event",
  }).open;
  assert.equal(check("云帆科技：面试暂定12月29日14:00，确认后再通知您。"), true);
  assert.equal(check("云帆科技：面试12月29日14:00，地点待定。"), undefined);
});

test("times that do not fit are not proposed back, nor those the employer called full", async () => {
  const { notices, apply } = await noticeDialog();
  await apply("云帆科技");
  const view = await notices.check({
    text: "云帆科技：您好，12月25日10:00的名额已满。面试还可以选 12月28日14:00、12月29日 16:00，您看哪个方便？",
  });
  assert.deepEqual(view.choose?.off, ["2026-12-25T10:00"]);
  const at = (wall: string) => Date.parse(`${wall}+08:00`);
  const refused = [...view.choose.off, ...view.choose.options.map((item) => item.at)]
    .map((wall) => ({ start: at(wall), end: at(wall) + 3_600_000 }));
  const slots = (avoid?: typeof refused) => freeSlots({
    now: NOW, zone: ZONE, deviceZone: ZONE, minutes: 60, interviews: [], refused: avoid,
  }).map((item) => new Date(item.start + 8 * 3_600_000).toISOString().slice(0, 16));
  assert.deepEqual(slots(), ["2026-12-25T10:00", "2026-12-28T14:00", "2026-12-29T16:00"]);
  assert.deepEqual(slots(refused), ["2026-12-25T14:00", "2026-12-28T16:00", "2026-12-29T10:00"]);
});

test("a new time to book after a cancellation calls off the old interview, or says that it is still written down", async () => {
  const { notices, apply, interview } = await noticeDialog();
  const saved = await apply("Contoso", "Designer", "interviewing");
  const text = "Contoso: we had to cancel your interview on January 6. Please pick a new time: https://calendly.com/contoso/again";
  const warnings = async (cancel?: string) => {
    const view = await notices.check({ text, ...cancel ? { cancel } : {} });
    assert.ok(view.recognized && view.update);
    assert.equal(view.choose?.unreadable, false);
    return view.update.warnings.filter((item) => item.startsWith("原来那场面试"));
  };
  assert.equal((await warnings()).length, 0);
  await interview(saved.id, "2027-01-06T18:00");
  assert.equal((await warnings()).length, 0, "ticked to be called off");
  assert.equal((await warnings("none")).length, 1);
});

test("times to choose from are read without the word interview where the user pastes the notice, not in a mailbox", async () => {
  const cases: [string, string][] = [
    ["请从以下时段选一个：12月29日 10:00、12月29日 14:00、12月30日 16:00，回复我即可【星河科技】", "pick 2026-12-29T10:00, 2026-12-29T14:00, 2026-12-30T16:00"],
    ["Please pick a slot that works for you: December 29, 9:00 AM - 5:00 PM.", "span 2026-12-29T09:00~2026-12-29T17:00"],
    ["Hi Lan, are you available on Tuesday, Dec 29 at 2pm for a 45-minute call? If not, Wednesday 10am also works.", "pick 2026-12-29T14:00/45, 2026-12-30T10:00/45"],
    // A page to book on may be about anything, and a time alone is no question.
    ["请从以下页面选一个时间段：https://example.com/book/1", "none"],
    ["12月29日 10:00、12月29日 14:00 停水", "none"],
  ];
  for (const [text, want] of cases) {
    assert.equal(reading(text, undefined, true), want, text);
    assert.equal(reading(text), "none", text);
  }
  assert.equal(reading("【星河科技】请从以下面试时间选一个：12月29日 10:00、12月30日 16:00"), "pick 2026-12-29T10:00, 2026-12-30T16:00");

  const { notices, apply } = await noticeDialog();
  await apply("星河科技");
  const view = await notices.check({ text: cases[0]![0] });
  assert.ok("choose" in view && view.choose);
  assert.deepEqual(view.choose.options.map(({ at }) => at), ["2026-12-29T10:00", "2026-12-29T14:00", "2026-12-30T16:00"]);
  const found = await notices.check({ text: cases[0]![0] }, "2026-12-24T01:00:00Z");
  assert.ok(!("choose" in found && found.choose));
});
