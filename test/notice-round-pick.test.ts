import assert from "node:assert/strict";
import test from "node:test";

import type { NoticeCheckView } from "../src/desktop/shared/types.js";
import { noticeDialog, NOW } from "./support/notice-tracker.js";

function seen(view: NoticeCheckView) {
  assert.ok(view.recognized, "the notice is recognized");
  return view;
}
const SECOND = "【星河科技】邀请您12月29日16:30参加一面";

async function saved() {
  const tracker = await noticeDialog();
  const application = await tracker.apply("星河科技", "数据分析师", "interviewing");
  const round = await tracker.interview(application.id, "2026-12-28T14:00");
  const rounds = async () => (await tracker.interviews.list(application.id)).sort((a, b) => a.roundNumber - b.roundNumber)
    .map((item) => [item.roundNumber, item.scheduledAt, item.status]);
  return { ...tracker, application, round, rounds };
}

test("a second invitation at another time asks whether the interview moved, and moves it", async () => {
  const { notices, round, rounds } = await saved();
  const asked = seen(await notices.check({ text: SECOND }));
  assert.deepEqual([asked.update, asked.problem, asked.pick!.why], [null, null, "same_round"]);
  assert.deepEqual(asked.pick!.options, [
    { value: round.id, round: 1, interviewType: "video", companyName: "星河科技", from: "2026-12-28T14:00", to: "2026-12-29T16:30" },
    { value: "new", round: null, interviewType: null, companyName: "星河科技", from: null, to: "2026-12-29T16:30" },
  ]);
  const moved = seen(await notices.check({ text: SECOND, round: round.id }));
  assert.equal(moved.update!.facts.find((item) => item.label === "时间")!.value, "2026-12-28 14:00 → 2026-12-29 16:30");
  assert.ok(moved.pick, "the choice can still be changed");
  await notices.save(moved.update!.id);
  assert.deepEqual(await rounds(), [[1, "2026-12-29T08:30:00.000Z", "scheduled"]]);
});

test("choosing another interview keeps the saved one and takes the next number", async () => {
  const { notices, rounds } = await saved();
  const view = seen(await notices.check({ text: SECOND, round: "new" }));
  await notices.save(view.update!.id);
  assert.deepEqual(await rounds(), [[1, "2026-12-28T06:00:00.000Z", "scheduled"], [2, "2026-12-29T08:30:00.000Z", "scheduled"]]);
});

test("an invitation without a round number asks while a saved interview is still to come", async () => {
  const { notices } = await saved();
  assert.equal(seen(await notices.check({ text: "【星河科技】邀请您12月29日16:30参加面试" })).pick!.options.length, 2);
  assert.equal(seen(await notices.check({ text: "【星河科技】邀请您12月29日16:30参加二面" })).pick, undefined, "二面 is the next one");
});

test("a moved interview is found by its old time among several", async () => {
  const { notices, application, interview, rounds } = await saved();
  await interview(application.id, "2026-12-30T10:00", 2);
  const view = seen(await notices.check({ text: "【星河科技】原定12月30日10:00的面试改到12月31日11:00。" }));
  assert.equal(view.pick, undefined);
  await notices.save(view.update!.id);
  assert.deepEqual((await rounds())[1], [2, "2026-12-31T03:00:00.000Z", "scheduled"]);
  const again = seen(await notices.check({ text: "【星河科技】原定12月30日10:00的面试改到12月31日11:00。" }));
  assert.deepEqual([again.update, again.pick], [null, undefined]);
  assert.match(again.problem!, /没有需要更新的内容/u);
});

test("an old time that fits nothing saved is told, and the user picks", async () => {
  const { notices, round } = await saved();
  const view = seen(await notices.check({ text: "【星河科技】原定12月27日10:00的面试改到12月29日16:30。" }));
  assert.deepEqual([view.update, view.pick!.why, view.pick!.options.map((item) => item.value)], [null, "old_time", [round.id, "new"]]);
});

test("only a clock or an amount takes the rest from the saved interview, and says so", async () => {
  for (const [text, at] of [
    ["【星河科技】您的面试时间由14:00改到16:30。", "2026-12-28T08:30:00.000Z"],
    ["【星河科技】您的面试推迟一小时。", "2026-12-28T07:00:00.000Z"],
    ["【星河科技】您的面试顺延一天。", "2026-12-29T06:00:00.000Z"],
    ["【星河科技】原定12月28日14:00的面试推迟一小时。", "2026-12-28T07:00:00.000Z"],
  ] as const) {
    const { notices, rounds } = await saved();
    const view = seen(await notices.check({ text }));
    assert.ok(view.update, `${text} ${view.problem}`);
    assert.equal(view.update!.warnings.some((item) => /推算/u.test(item)), !text.includes("原定"), text);
    await notices.save(view.update!.id);
    assert.deepEqual(await rounds(), [[1, at, "scheduled"]], text);
  }
});

test("an amount with nothing to count from is handed back", async () => {
  const { notices, apply } = await noticeDialog();
  await apply("星河科技", "数据分析师");
  const view = seen(await notices.check({ text: "【星河科技】您的面试推迟一小时。" }));
  assert.equal(view.update, null);
  assert.match(view.problem!, /没有写全新的日期和时间/u);
});

test("a change or a cancellation that could mean two rounds lists them", async () => {
  const { notices, application, round, interview, interviews } = await saved();
  const two = await interview(application.id, "2026-12-30T10:00", 2);
  const changed = seen(await notices.check({ text: "【星河科技】您的面试改到12月31日11:00" }));
  assert.deepEqual([changed.pick!.why, changed.pick!.options.map((item) => item.value)], ["unsure", [round.id, two.id, "new"]]);
  const text = "【星河科技】原定的面试取消，抱歉。";
  const canceled = seen(await notices.check({ text }));
  assert.deepEqual([canceled.pick!.canceled, canceled.pick!.options.map((item) => item.value)], [true, [round.id, two.id]]);
  assert.equal(seen(await notices.check({ text, round: "new" })).update, null, "there is nothing new to cancel");
  await notices.save(seen(await notices.check({ text, round: two.id })).update!.id);
  assert.deepEqual((await interviews.list(application.id)).filter((item) => item.status === "canceled").map((item) => item.id), [two.id]);
});

test("a mail older than the last change of the interview is marked as possibly out of date", async () => {
  const { notices } = await saved();
  const before = new Date(NOW - 86_400_000 * 30).toISOString();
  assert.equal(seen(await notices.check({ text: SECOND }, before)).pick!.older, true);
  assert.equal(seen(await notices.check({ text: SECOND })).pick!.older, undefined);
});

test("an amount in a mail that came before the last change is not applied a second time", async () => {
  const { notices, round } = await saved();
  const view = seen(await notices.check({ text: "【星河科技】您的面试推迟一小时。" }, new Date(NOW - 86_400_000 * 30).toISOString()));
  assert.equal(view.update, null, round.id);
  assert.match(view.problem!, /收到这封邮件之后改过/u);
});
