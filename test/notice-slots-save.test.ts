import assert from "node:assert/strict";
import test from "node:test";

import type { NoticeCheckView } from "../src/desktop/shared/types.js";
import { noticeDialog } from "./support/notice-tracker.js";

const THREE = "【云帆科技】邀请您参加面试，可选时间：12月28日 10:00、12月29日 14:00、12月30日 16:00，请回复您方便的时间。";
const LINK = "【云帆科技】请于12月27日18:00前完成面试时间预约：https://hr.yunfan.example/book?id=7";

function recognized(view: NoticeCheckView) {
  assert.ok(view.recognized && view.update, "there is something to save");
  return view;
}
const facts = (view: NoticeCheckView) => Object.fromEntries(recognized(view).update!.facts.map((item) => [item.label, item.value]));

test("several times are listed with what they run into; the picked one is saved and can be taken back", async () => {
  const { notices, apply, interview, interviews, applications } = await noticeDialog();
  const saved = await apply("云帆科技");
  const other = await apply("星河科技", "数据分析师", "interviewing");
  await interview(other.id, "2026-12-29T14:30");
  const open = await notices.check({ text: THREE });
  assert.ok(!open.recognized && open.manual && open.choose);
  assert.deepEqual(open.choose.options.map((item) => [item.at, item.clash?.company]),
    [["2026-12-28T10:00", undefined], ["2026-12-29T14:00", "星河科技"], ["2026-12-30T16:00", undefined]]);
  assert.equal((await interviews.list(saved.id)).length, 0, "nothing is chosen for the user");

  const view = await notices.check({ text: THREE, manual: { as: "interview", at: "2026-12-30T16:00" } });
  assert.equal(facts(view)["时间"], "2026-12-30 16:00");
  assert.ok(recognized(view).update!.warnings.includes("这是你选的时间，对方确认前可能会变"));
  const result = await notices.save(recognized(view).update!.id);
  assert.equal((await interviews.list(saved.id))[0]!.scheduledAt, "2026-12-30T08:00:00.000Z");
  assert.equal((await notices.undo(result.undoId!)).status, "undone");
  assert.equal((await interviews.list(saved.id)).length, 0);
  assert.equal((await applications.getApplication(saved.id)).status, "applied");
});

test("a span gives hours that run into nothing", async () => {
  const { notices, apply, interview } = await noticeDialog();
  await apply("云帆科技");
  const other = await apply("星河科技", "数据分析师", "interviewing");
  await interview(other.id, "2026-12-31T14:00");
  const view = await notices.check({ text: "云帆科技：下周四下午2点到5点哪个时间方便面试？" });
  const choose = view.recognized ? view.choose : view.choose;
  assert.equal(choose?.kind, "window");
  assert.deepEqual(choose.spans, [{ from: "2026-12-31T14:00", to: "2026-12-31T17:00" }]);
  assert.deepEqual(choose.options.map((item) => item.at), ["2026-12-31T16:00"]);
});

test("a booking page is kept as a task with its last moment, and nothing else changes", async () => {
  const { notices, apply, applications, reminders, interviews } = await noticeDialog();
  const saved = await apply("云帆科技");
  const view = await notices.check({ text: LINK });
  assert.equal(recognized(view).choose?.kind, "link");
  assert.equal(facts(view)["链接"], "https://hr.yunfan.example/book?id=7");
  const result = await notices.save(recognized(view).update!.id);
  const [task] = await reminders.list(saved.id);
  assert.deepEqual([task!.title, task!.link, task!.dueAt],
    ["选面试时间 · 2026-12-27 18:00", "https://hr.yunfan.example/book?id=7", "2026-12-27T10:00:00.000Z"]);
  assert.equal((await applications.getApplication(saved.id)).status, "applied");
  assert.equal((await interviews.list(saved.id)).length, 0);
  const again = await notices.check({ text: LINK });
  assert.ok(again.recognized && !again.update && again.problem, "the same page is not kept twice");
  assert.equal((await notices.undo(result.undoId!)).status, "undone");
  assert.equal((await reminders.list(saved.id)).length, 0);
});

test("without a last day none is made up", async () => {
  const { notices, apply, reminders } = await noticeDialog();
  const saved = await apply("云帆科技");
  const view = await notices.check({ text: "云帆科技面试：请点击链接预约面试时间 https://a.example/book" });
  assert.equal(facts(view)["截止时间"], undefined);
  await notices.save(recognized(view).update!.id);
  const [task] = await reminders.list(saved.id);
  assert.deepEqual([task!.title, task!.dueAt, task!.remindAt], ["选面试时间", undefined, "2026-12-25T01:00:00.000Z"]);
});

test("a span offered beside single times is listed with them", async () => {
  const { notices, apply } = await noticeDialog();
  await apply("云帆科技");
  const view = await notices.check({ text: "云帆科技面试：可选 12月28日 10:00、12月29日 14:00，或者 1月4日下午2点到5点之间任选。" });
  const choose = view.choose;
  assert.equal(choose?.spans.length, 1);
  assert.deepEqual(choose.options.map((item) => item.at), [
    "2026-12-28T10:00", "2026-12-29T14:00", "2027-01-04T14:00", "2027-01-04T15:00", "2027-01-04T16:00",
  ]);
});
