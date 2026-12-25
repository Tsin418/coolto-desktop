import assert from "node:assert/strict";
import test from "node:test";
import { pathToFileURL } from "node:url";

import type { NoticeCheckView } from "../src/desktop/shared/types.js";
import { readAskedMove } from "../src/inbox-signals/notice-asked-move.js";
import { noticeDialog, NOW } from "./support/notice-tracker.js";

async function world() {
  const value = await noticeDialog();
  const saved = await value.apply("云帆科技", "后端开发工程师", "interviewing");
  await value.interview(saved.id, "2026-12-30T14:00:00+08:00");
  const rounds = async () => (await value.interviews.list(saved.id)).map((item) => [item.roundNumber, item.status, item.scheduledAt]);
  const tasks = async () => (await value.reminders.list(saved.id)).map((item) => [item.title.split(" · ")[0], item.status]).sort();
  const save = async (view: NoticeCheckView) => {
    assert.ok(view.recognized && view.update, JSON.stringify(view));
    await value.notices.save(view.update.id);
    return view.update;
  };
  return { ...value, id: saved.id, rounds, tasks, save };
}

const TALK = [1, "scheduled", "2026-12-30T06:00:00.000Z"];

test("a cancelled test leaves the interview of that day, and its task is for a test", async () => {
  const { notices, rounds, tasks, save } = await world();
  const view = await notices.check({ text: "【云帆科技】12月30日的笔试取消，请重新预约：https://exam.yunfan.example/b" });
  assert.equal(view.recognized && view.callOff, undefined);
  const update = await save(view);
  assert.ok(!update.warnings.some((item) => item.includes("原来那场面试")));
  assert.deepEqual(await rounds(), [TALK]);
  assert.deepEqual(await tasks(), [["选笔试时间", "scheduled"]]);
});

test("dropping the online form of an interview calls nothing off", async () => {
  for (const text of [
    "云帆科技：原定12月30日14:00的面试取消线上形式，改为现场，时间不变。",
    "云帆科技：原定12月30日14:00的面试取消线下方式。",
  ]) {
    const { notices, rounds } = await world();
    const view = await notices.check({ text });
    if (view.recognized && view.update) await notices.save(view.update.id);
    assert.deepEqual(await rounds(), [TALK], text);
  }
});

test("a plain cancellation that may be arranged later is read", async () => {
  const { notices, rounds, save } = await world();
  await save(await notices.check({ text: "云帆科技通知：很抱歉，12月30日14:00的面试取消，后续如有安排再联系您。" }));
  assert.deepEqual(await rounds(), [[1, "canceled", "2026-12-30T06:00:00.000Z"]]);
});

test("a later move of the interview leaves the task to book the next round", async () => {
  for (const text of [
    "【云帆科技】原定于12月30日14:00的面试改为12月31日14:00，请知悉。",
    "【云帆科技】原定12月30日14:00的面试取消，新的时间为12月31日15:00。",
  ]) {
    const { notices, tasks, save } = await world();
    await save(await notices.check({ text: "【云帆科技】请于12月29日18:00前完成二面时间预约：https://hr.yunfan.example/book?id=2" }));
    const update = await save(await notices.check({ text }));
    assert.ok(update.warnings.some((item) => item.includes("没有替你完成")), text);
    assert.deepEqual(await tasks(), [["选面试时间", "scheduled"]], text);
  }
});

test("a booking that says it went through finishes the task also when it moves the interview", async () => {
  const { notices, tasks, save } = await world();
  await save(await notices.check({ text: "【云帆科技】请于12月29日18:00前完成面试时间预约：https://hr.yunfan.example/book?id=3" }));
  await save(await notices.check({ text: "【云帆科技】预约成功。原定于12月30日14:00的面试改为12月31日14:00。" }));
  assert.deepEqual(await tasks(), [["选面试时间", "dismissed"]]);
});

test("moving the hour to arrive, a lunch or a talk about pay moves no interview", () => {
  for (const text of [
    "云帆科技面试：能否请您把到场时间提前到下午1点45分？面试还是2点开始。",
    "云帆科技：午餐会能不能改到12月31日12:00？面试安排不变。",
    "Northwind: could you change your arrival to 1:45pm on December 30? The interview itself stays at 2pm.",
    "Northwind: can we move our salary call to Friday 3pm?",
  ]) assert.equal(readAskedMove(text, { now: NOW, deviceZone: "Asia/Shanghai", pasted: true }), null, text);
});

test("a question to move a test does not offer to move the interview", async () => {
  const { notices } = await world();
  const view = await notices.check({ text: "云帆科技：笔试能否推迟到12月31日10:00？" });
  assert.ok(!view.recognized);
  assert.equal(view.choose?.current, undefined);
});

test("after a move is saved the reply that is owed agrees to the new time, typed or offered", async () => {
  // Loaded by its address: the page's files are checked by their own type check.
  const { movedReply } = await import(pathToFileURL(`${process.cwd()}/src/desktop/renderer/src/mail/slot-reply.ts`).href);
  const choose = { kind: "move" as const, current: "2026-12-30T14:00", options: [], spans: [], off: [], unreadable: false };
  const request = movedReply(choose, { applicationId: "a", notice: "n", test: false }, "2026-12-31T10:00");
  assert.deepEqual([request.kind, request.proposed?.moving, request.proposed?.start],
    ["confirm", "agree", new Date("2026-12-31T10:00").getTime()]);
});

test("something else that is off calls no interview off that still stands", async () => {
  for (const text of [
    "云帆科技：另一位候选人的面试取消了，您的面试仍在12月30日14:00。",
    "云帆科技: The parking reservation for your interview on Dec 30 at 2pm has been cancelled; the interview itself is unchanged.",
    "云帆科技：12月30日的笔试取消，面试照常进行。",
  ]) {
    const { notices, rounds } = await world();
    const view = await notices.check({ text });
    assert.equal(view.recognized && Boolean(view.update), false, text);
    assert.deepEqual(await rounds(), [TALK], text);
  }
});

test("an interview that cannot take place as planned is still called off", async () => {
  const { notices, rounds, save } = await world();
  await save(await notices.check({ text: "云帆科技：因天气原因，12月30日的面试无法如期举行，现取消，敬请谅解。" }));
  assert.deepEqual(await rounds(), [[1, "canceled", "2026-12-30T06:00:00.000Z"]]);
});

test("a cancellation with a page to choose a new time on is read in everyday words too", async () => {
  const { notices, rounds, tasks, save } = await world();
  await save(await notices.check({ text: "云帆科技：面试官临时出差，12月30日14:00的面试先取消，您可以在 https://hr.yunfan.example/s/9 重新选时间。" }));
  assert.deepEqual(await rounds(), [[1, "canceled", "2026-12-30T06:00:00.000Z"]]);
  assert.deepEqual(await tasks(), [["选面试时间", "scheduled"]]);
});

test("the usual ways to ask for another time list that time", () => {
  const cases: [string, Array<[string | null, number | null]>][] = [
    ["不好意思，30号下午两点能改到四点吗？", [["2026-12-30", 960]]],
    ["我们能把面试从30号下午两点提前到上午十点吗？", [["2026-12-30", 600]]],
    ["Would you be able to do 4pm instead of 2pm on Dec 30 for your interview?", [["2026-12-30", 960]]],
    ["Could you do Dec 31 at 10am or 11am instead?", [["2026-12-31", 600], ["2026-12-31", 660]]],
  ];
  for (const [text, want] of cases) {
    const asked = readAskedMove(text, { now: NOW, deviceZone: "Asia/Shanghai", pasted: true });
    assert.deepEqual(asked?.proposed.map(({ day, minutes }) => [day, minutes]), want, text);
  }
  for (const text of ["您好，我能改到31号下午三点吗？", "这个岗位能提前到1月5日入职吗？"]) {
    assert.equal(readAskedMove(text, { now: NOW, deviceZone: "Asia/Shanghai", pasted: true }), null, text);
  }
});
