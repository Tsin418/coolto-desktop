import assert from "node:assert/strict";
import test from "node:test";

import type { NoticeCheckView } from "../src/desktop/shared/types.js";
import { noticeDialog } from "./support/notice-tracker.js";

function recognized(view: NoticeCheckView) {
  assert.ok(view.recognized, "there is something to save");
  return view;
}
const facts = (view: NoticeCheckView) => Object.fromEntries(recognized(view).update!.facts.map((item) => [item.label, item.value]));
const UNCOUNTED = "【云帆科技】请在3个工作日内完成在线测评";

test("a notice whose time cannot be told offers the application and a field for the time", async () => {
  const { notices, apply, applications, reminders } = await noticeDialog();
  const saved = await apply("云帆科技");
  const view = await notices.check({ text: UNCOUNTED });
  assert.ok(!view.recognized && view.manual);
  assert.deepEqual([view.doubt, view.manual.kinds, view.manual.target], ["time", ["due", "test"], { applicationId: saved.id }]);

  const typed = await notices.check({
    text: UNCOUNTED, target: view.manual.target!, manual: { as: "due", at: "2026-12-29T18:00" },
  });
  assert.equal(facts(typed)["截止时间"], "2026-12-29 18:00 (Asia/Shanghai)");
  const result = await notices.save(recognized(typed).update!.id);
  assert.equal((await applications.getApplication(saved.id)).status, "screening");
  assert.equal((await reminders.list(saved.id))[0]!.title, "完成测评 · 2026-12-29 18:00");

  assert.equal((await notices.undo(result.undoId!)).status, "undone");
  assert.equal((await applications.getApplication(saved.id)).status, "applied");
  assert.equal((await reminders.list(saved.id)).length, 0);
});

test("a typed interview time keeps the length and the interviewer, and undo takes all of it back", async () => {
  const { notices, apply, applications, interviews } = await noticeDialog();
  const saved = await apply("微光科技");
  const text = "【微光科技】邀请您参加技术面试，时间下周二或周三下午，大概1小时，面试官是刘工";
  const typed = await notices.check({ text, manual: { as: "interview", at: "2026-12-29T15:00" } });
  assert.deepEqual([facts(typed)["时间"], facts(typed)["时长（分钟）"], facts(typed)["面试官"]].map(Boolean), [true, true, true]);
  const result = await notices.save(recognized(typed).update!.id);
  const [round] = await interviews.list(saved.id);
  assert.deepEqual([round!.scheduledAt, round!.durationMinutes, round!.interviewer],
    ["2026-12-29T07:00:00.000Z", 60, "刘工"]);
  await notices.undo(result.undoId!);
  assert.equal((await interviews.list(saved.id)).length, 0);
  assert.equal((await applications.getApplication(saved.id)).status, "applied");
});

test("no field is offered for what has no time, or when nothing says what it is about", async () => {
  const { notices, apply } = await noticeDialog();
  await apply("星河科技");
  for (const text of ["今晚吃什么", "下周找个时间聊聊"]) {
    assert.deepEqual(await notices.check({ text }), { recognized: false, doubt: "kind" }, text);
  }
});

test("a written test moves the application to screening only, and never back", async () => {
  const { notices, apply, applications, interviews } = await noticeDialog();
  const fresh = await apply("远山网络");
  const later = await apply("星河科技", "数据分析师", "interviewing");
  for (const [company, application, status] of [["远山网络", fresh, "screening"], ["星河科技", later, "interviewing"]] as const) {
    const view = await notices.check({ text: `【${company}】您的笔试时间为12月27日 14:00-16:00` });
    await notices.save(recognized(view).update!.id);
    assert.equal((await applications.getApplication(application.id)).status, status, company);
    assert.equal((await interviews.list(application.id))[0]!.interviewType, "assessment");
  }
});

test("a chat head is not the time, and counts for the day words like 明天 start from", async () => {
  const { notices, apply, interviews } = await noticeDialog();
  const saved = await apply("微光科技");
  const view = recognized(await notices.check({ text: "王HR 昨天 21:15\n微光科技：明天下午3点来公司面试" }));
  assert.ok(view.update!.warnings.some((item) => item.includes("发送日期")));
  await notices.save(view.update!.id);
  assert.equal((await interviews.list(saved.id))[0]!.scheduledAt, "2026-12-24T07:00:00.000Z");
});

test("a counted deadline says that it was worked out", async () => {
  const { notices, apply } = await noticeDialog();
  await apply("云帆科技");
  const view = recognized(await notices.check({ text: "【云帆科技】请在收到短信后48小时内完成在线测评" }));
  assert.ok(view.update!.warnings.some((item) => item.includes("从现在起算")), view.update!.warnings.join());
  assert.equal(facts(view)["截止时间"], "2026-12-26 10:00 (Asia/Shanghai)");
});

test("the only open application of the company the notice names is chosen, also from its job title", async () => {
  const { notices, apply } = await noticeDialog();
  const chat = await apply("猎头推荐", "深圳 飞鸟云 资深后端开发 40-55K");
  await apply("沧海支付", "高级Go工程师");
  const text = "您好，飞鸟云邀请您参加资深后端开发一面，时间：12月28日 14:30";
  assert.deepEqual(recognized(await notices.check({ text })).target, { applicationId: chat.id });
  await apply("飞鸟云", "资深后端开发（北京）");
  await apply("飞鸟云", "资深后端开发（上海）");
  assert.equal(recognized(await notices.check({ text })).target, null, "two fit, so nothing is guessed");
});
