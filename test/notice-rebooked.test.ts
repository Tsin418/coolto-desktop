import assert from "node:assert/strict";
import test from "node:test";

import type { NoticeCheckView } from "../src/desktop/shared/types.js";
import { readRebooking } from "../src/inbox-signals/notice-rebooked.js";
import { noticeDialog, NOW } from "./support/notice-tracker.js";

const OLD = "2026-12-28T14:00:00+08:00";
const LINK = "【云帆科技】您原定12月28日14:00的面试因故取消，请点击链接重新预约：https://hr.yunfan.example/book?id=8";
const NEW_TIME = "Hi, we need to cancel your interview with Yunfan on Dec 28 at 2pm. Your new interview is on Jan 5 at 10am.";

function ready(view: NoticeCheckView) {
  assert.ok(view.recognized && view.update, JSON.stringify(view));
  return view;
}

async function world(...times: string[]) {
  const value = await noticeDialog();
  const saved = await value.apply("云帆科技", "后端开发工程师", "interviewing");
  const english = await value.apply("Yunfan", "Backend Engineer", "interviewing");
  const id = times.length ? saved.id : english.id;
  for (const [index, time] of (times.length ? times : [OLD]).entries()) await value.interview(id, time, index + 1);
  const rounds = async (of = id) => (await value.interviews.list(of))
    .map((item) => [item.roundNumber, item.status, item.scheduledAt]).sort();
  return { ...value, id, english: english.id, rounds };
}

test("a cancellation with a booking page calls off the old interview and keeps the page as a task", async () => {
  const { notices, id, rounds, reminders } = await world(OLD);
  const view = ready(await notices.check({ text: LINK }));
  assert.deepEqual([view.callOff?.why, view.callOff?.options[0]?.at], ["only", "2026-12-28T14:00"]);
  assert.equal(view.callOff!.value, view.callOff!.options[0]!.id, "ticked from the start");
  const result = await notices.save(view.update!.id);
  assert.deepEqual(await rounds(), [[1, "canceled", "2026-12-28T06:00:00.000Z"]]);
  assert.equal((await reminders.list(id)).filter((item) => item.link).length, 1);
  assert.equal((await notices.undo(result.undoId!)).status, "undone");
  assert.deepEqual(await rounds(), [[1, "scheduled", "2026-12-28T06:00:00.000Z"]]);
  assert.equal((await reminders.list(id)).length, 0);
});

test("a cancellation with a new time calls off the old one and adds the new one; undo restores", async () => {
  const { notices, rounds } = await world();
  const view = ready(await notices.check({ text: NEW_TIME }));
  assert.equal(view.pick, undefined, "nobody is asked whether it moved");
  const result = await notices.save(view.update!.id);
  assert.deepEqual(await rounds(), [[1, "canceled", "2026-12-28T06:00:00.000Z"], [2, "scheduled", "2027-01-05T02:00:00.000Z"]]);
  assert.equal((await notices.undo(result.undoId!)).status, "undone");
  assert.deepEqual(await rounds(), [[1, "scheduled", "2026-12-28T06:00:00.000Z"]]);
});

test("unticked, the old interview stays", async () => {
  const { notices, rounds } = await world();
  const view = ready(await notices.check({ text: NEW_TIME }));
  const kept = ready(await notices.check({ text: NEW_TIME, target: view.target!, cancel: "none" }));
  await notices.save(kept.update!.id);
  assert.deepEqual((await rounds()).map((item) => item[1]), ["scheduled", "scheduled"]);
});

test("with several interviews ahead and no time named the user says which is off", async () => {
  const { notices, rounds } = await world(OLD, "2026-12-30T10:00:00+08:00");
  const text = "【云帆科技】您的面试取消，请点击链接重新预约：https://hr.yunfan.example/book?id=8";
  const view = await notices.check({ text });
  assert.ok(view.recognized && !view.update, "nothing to save until chosen");
  assert.deepEqual([view.callOff?.why, view.callOff?.value, view.callOff?.options.length], ["unsure", "", 2]);
  const second = view.callOff!.options[1]!.id;
  const chosen = ready(await notices.check({ text, target: view.target!, cancel: second }));
  await notices.save(chosen.update!.id);
  assert.deepEqual((await rounds()).map((item) => item[1]), ["scheduled", "canceled"]);
});

test("with times to choose from the old one is called off when the picked one is saved", async () => {
  const { notices, rounds } = await world(OLD);
  const text = "【云帆科技】12月28日14:00的面试取消，请从以下时间重新选择：1月5日 10:00、1月6日 14:00。";
  const view = ready(await notices.check({ text, manual: { as: "interview", at: "2027-01-06T14:00" } }));
  assert.equal(view.callOff?.why, "only");
  await notices.save(view.update!.id);
  assert.deepEqual(await rounds(), [[1, "canceled", "2026-12-28T06:00:00.000Z"], [2, "scheduled", "2027-01-06T06:00:00.000Z"]]);
});

test("other words about other times arrange nothing", () => {
  for (const text of [
    "【云帆科技】12月28日14:00的面试取消，请知悉。",
    "【云帆科技】12月28日的面试取消，12月30日的面试不变。",
    "【云帆科技】12月28日14:00的面试取消，请按时参加12月30日10:00的面试。",
    "【云帆科技】如您需要取消12月28日14:00的面试，请点击链接：https://hr.yunfan.example/c",
  ]) assert.equal(readRebooking(text, { now: NOW, deviceZone: "Asia/Shanghai", pasted: true }), null, text);
});

test("the old time need not be named for the cancellation and the new time to be read", async () => {
  const { notices, rounds } = await world(OLD);
  const view = ready(await notices.check({ text: "【云帆科技】您好，原定的后端开发工程师面试取消，请改为 1月8日 10:00 参加视频面试。" }));
  assert.equal(view.callOff?.why, "only");
  await notices.save(view.update!.id);
  assert.deepEqual(await rounds(), [[1, "canceled", "2026-12-28T06:00:00.000Z"], [2, "scheduled", "2027-01-08T02:00:00.000Z"]]);
});
