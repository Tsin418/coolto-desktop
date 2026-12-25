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
