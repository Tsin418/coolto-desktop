import assert from "node:assert/strict";
import test from "node:test";

import type { NoticeCheckView } from "../src/desktop/shared/types.js";
import { readAskedMove } from "../src/inbox-signals/notice-asked-move.js";
import { writeReply } from "../src/reply/write-reply.js";
import { noticeDialog, NOW } from "./support/notice-tracker.js";

const EARLIER = "云帆科技面试：之前约的29号下午两点，能不能提前到上午十一点？";

async function world() {
  const value = await noticeDialog();
  const saved = await value.apply("云帆科技", "后端开发工程师", "interviewing");
  const round = await value.interview(saved.id, "2026-12-29T14:00:00+08:00", 2);
  await value.reminders.create(saved.id, {
    interviewRoundId: round.id, title: "出发", remindAt: "2026-12-29T13:00:00+08:00", status: "scheduled",
  });
  return { ...value, id: saved.id, round };
}

const asked = (view: NoticeCheckView) => [view.choose?.kind, view.choose?.current, view.choose?.options.map((item) => item.at), view.choose?.days];

test("a question to move the interview lists the times and changes nothing by itself", async () => {
  const { notices, id, interviews } = await world();
  const view = await notices.check({ text: EARLIER });
  assert.ok(!view.recognized && view.manual);
  assert.deepEqual(asked(view), ["move", "2026-12-29T14:00", ["2026-12-29T11:00"], undefined]);
  assert.equal((await interviews.list(id))[0]!.scheduledAt, "2026-12-29T06:00:00.000Z");
});

test("agreeing moves the same interview, and undo puts it back", async () => {
  const { notices, id, round, interviews } = await world();
  const view = await notices.check({ text: EARLIER, manual: { as: "interview", at: "2026-12-29T11:00" } });
  assert.ok(view.recognized && view.update, JSON.stringify(view));
  assert.equal(view.pick, undefined);
  const result = await notices.save(view.update.id);
  const [moved, ...others] = await interviews.list(id);
  assert.deepEqual([others.length, moved!.id, moved!.roundNumber, moved!.scheduledAt], [0, round.id, 2, "2026-12-29T03:00:00.000Z"]);
  assert.equal((await notices.undo(result.undoId!)).status, "undone");
  assert.equal((await interviews.list(id))[0]!.scheduledAt, "2026-12-29T06:00:00.000Z");
});

test("English with two times, and days without a clock", async () => {
  const value = await noticeDialog();
  const saved = await value.apply("Northwind", "Designer", "interviewing");
  await value.interview(saved.id, "2027-01-07T11:00:00+08:00");
  const two = await value.notices.check({ text: "Northwind: could we push your interview from Jan 7 at 11am to 2pm or 3pm?" });
  assert.deepEqual(asked(two), ["move", "2027-01-07T11:00", ["2027-01-07T14:00", "2027-01-07T15:00"], undefined]);
  const days = await value.notices.check({ text: "Northwind 面试：改到1月8日或9日，您看哪天可以？" });
  assert.deepEqual(asked(days), ["move", "2027-01-07T11:00", [], ["2027-01-08", "2027-01-09"]]);
});

test("an old time that fits no saved interview asks which one moves", async () => {
  const { notices } = await world();
  const view = await notices.check({
    text: "云帆科技面试：之前约的28号下午两点，能不能提前到上午十一点？", manual: { as: "interview", at: "2026-12-28T11:00" },
  });
  assert.ok(view.recognized && !view.update);
  assert.equal(view.pick?.why, "old_time");
});

test("the user's own wish, a condition and another subject ask for no move", () => {
  for (const text of [
    "我能不能改到29号下午3点？", "如需改期，可以改到其他时间吗请联系我们", "报告截止能不能推迟到29号？",
    "【星河科技】原定于12月28日14:00的面试改为12月29日16:30，请知悉。",
    "Could we move the interview to 3pm ET?",
  ]) assert.equal(readAskedMove(text, { now: NOW, deviceZone: "Asia/Shanghai", pasted: true }), null, text);
});

test("the reply agrees to the new time or asks to keep the old one", () => {
  const facts = {
    company: "云帆科技", role: "后端开发工程师", name: "", phone: "", contact: "", slots: [], zone: "Asia/Shanghai", missing: [],
    interview: { round: 1, type: "video" as const, start: Date.parse("2026-12-29T11:00:00+08:00"), timeZone: "Asia/Shanghai" },
  };
  for (const [lang, moving, says] of [
    ["zh", "agree", /改到12月29日.*没有问题/u], ["zh", "keep", /能否仍按原来的安排/u],
    ["en", "agree", /new time works/u], ["en", "keep", /Could we keep/u],
  ] as const) assert.match(writeReply("confirm", lang, "short", { ...facts, moving }).body, says);
});

test("a second hour said without morning or afternoon shares the word of the first", () => {
  const asked = readAskedMove("之前约的29号上午十点，能不能改到30号下午两点或者三点？", { now: NOW, deviceZone: "Asia/Shanghai", pasted: true });
  assert.deepEqual(asked?.proposed.map((time) => [time.day, time.minutes]), [["2026-12-30", 840], ["2026-12-30", 900]]);
});
