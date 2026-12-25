import assert from "node:assert/strict";
import test from "node:test";

import type { NoticeCheckView } from "../src/desktop/shared/types.js";
import { noticeDialog } from "./support/notice-tracker.js";

const link = (id: number) => `https://hr.yunfan.example/book?id=${id}`;
const ASK = (id: number) => `【云帆科技】请于12月27日18:00前完成面试时间预约：${link(id)}`;
const CONFIRMED = "【云帆科技】邀请您参加视频面试，时间：12月29日 14:00。";

function card(view: NoticeCheckView) {
  assert.ok(view.recognized && view.update, JSON.stringify(view));
  return { ...view.update, rows: Object.fromEntries(view.update.facts.map((item) => [item.label, item.value])) };
}

async function world(...asks: string[]) {
  const value = await noticeDialog();
  const saved = await value.apply("云帆科技");
  for (const text of asks) await value.notices.save(card(await value.notices.check({ text })).id);
  const states = async () => (await value.reminders.list(saved.id)).filter((item) => item.link)
    .map((item) => [item.link, item.status]).sort();
  return { ...value, id: saved.id, states };
}

test("the confirmation of a booked time finishes the task to book it, and undo brings both back", async () => {
  const { notices, id, states, interviews } = await world(ASK(1));
  const update = card(await notices.check({ text: CONFIRMED }));
  assert.equal(update.rows["一并完成的待办"], "选面试时间 · 2026-12-27 18:00");
  const result = await notices.save(update.id);
  assert.deepEqual(await states(), [[link(1), "dismissed"]]);
  assert.equal((await notices.undo(result.undoId!)).status, "undone");
  assert.deepEqual(await states(), [[link(1), "scheduled"]]);
  assert.equal((await interviews.list(id)).length, 0);
});

test("with two tasks only the one whose link the confirmation writes is finished", async () => {
  const { notices, states } = await world(ASK(1), ASK(2));
  const update = card(await notices.check({ text: `${CONFIRMED}如需修改请打开 ${link(2)}` }));
  await notices.save(update.id);
  assert.deepEqual(await states(), [[link(1), "scheduled"], [link(2), "dismissed"]]);
});

test("with two tasks and nothing to tell them apart none is touched, and the card says so", async () => {
  const { notices, states } = await world(ASK(1), ASK(2));
  const update = card(await notices.check({ text: CONFIRMED }));
  assert.equal(update.rows["一并完成的待办"], undefined);
  assert.ok(update.warnings.some((item) => item.includes("没有替你完成")));
  await notices.save(update.id);
  assert.deepEqual(await states(), [[link(1), "scheduled"], [link(2), "scheduled"]]);
});

test("moving an interview that was arranged before the task came leaves the task", async () => {
  const value = await noticeDialog();
  const saved = await value.apply("云帆科技", "后端开发工程师", "interviewing");
  await value.interview(saved.id, "2026-12-28T10:00:00+08:00");
  await new Promise((resolve) => setTimeout(resolve, 5));
  await value.reminders.create(saved.id, {
    interviewRoundId: null, title: "选面试时间", remindAt: "2026-12-26T01:00:00.000Z", status: "scheduled", link: link(9),
  });
  // The store stamps both with the real clock: the task is the newer one.
  const moved = "【云帆科技】原定于12月28日10:00的面试改为12月29日14:00，请知悉。";
  const first = card(await value.notices.check({ text: moved }));
  assert.equal(first.rows["一并完成的待办"], undefined, "the employer moves it; the newer task may be for the next round");
  assert.ok(first.warnings.some((item) => item.includes("没有替你完成")));
});

test("a test to book is not finished by an interview", async () => {
  const { notices, states } = await world("【云帆科技】请于12月27日18:00前预约笔试场次：https://exam.yunfan.example/a");
  const update = card(await notices.check({ text: CONFIRMED }));
  assert.equal(update.rows["一并完成的待办"], undefined);
  await notices.save(update.id);
  assert.deepEqual(await states(), [["https://exam.yunfan.example/a", "scheduled"]]);
});
