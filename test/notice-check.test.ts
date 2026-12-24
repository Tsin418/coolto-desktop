import assert from "node:assert/strict";
import test from "node:test";

import { NoticeCheckService } from "../src/desktop/main/mail-connections/notice-check-service.js";
import { noticeApplicationWriter } from "../src/desktop/main/mail-connections/notice-application-writer.js";
import { InterviewProposalService } from "../src/desktop/main/tracker/interview-proposal-service.js";
import { ReminderProposalService } from "../src/desktop/main/tracker/reminder-proposal-service.js";
import type { NoticeCheckView } from "../src/desktop/shared/types.js";
import { NOW, noticeTracker, ZONE } from "./support/notice-tracker.js";

async function dialog() {
  const tracker = await noticeTracker([]);
  const { applications, interviews, reminders, jobs } = tracker;
  const notices = new NoticeCheckService({
    applications, interviews, deviceZone: ZONE, now: () => NOW,
    interviewProposals: new InterviewProposalService(interviews), reminderProposals: new ReminderProposalService(reminders),
    newApplications: noticeApplicationWriter({ jobs, applications }),
  });
  return { ...tracker, notices };
}
function seen(view: NoticeCheckView) {
  assert.ok(view.recognized, "the notice is recognized");
  return view;
}
const facts = (view: NoticeCheckView) => Object.fromEntries(seen(view).update!.facts.map((item) => [item.label, item.value]));

test("a notice about a saved application is shown and saved without a model", async () => {
  const { notices, apply, applications, interviews, reminders } = await dialog();
  await apply("云海科技");
  const saved = await apply("星河科技有限公司", "数据分析师");
  const view = seen(await notices.check({
    text: "【星河科技】您应聘的数据分析师岗位一面安排在12月28日14:00，视频面试，请于12月26日18:00前回复确认。",
  }));
  assert.deepEqual(view.target, { applicationId: saved.id });
  assert.equal(view.applications[0]!.id, saved.id, "the named application comes first");
  assert.equal(view.applications.length, 2, "the user can still choose another one");
  const { 投递状态: status, ...rest } = facts(view);
  assert.match(status!, /^applied → .*interviewing$/u);
  assert.deepEqual(rest, {
    轮次: "1", 类型: "video", 时间: "2026-12-28 14:00", 时区: "Asia/Shanghai", 状态: "scheduled",
    原文中的时间: "【星河科技】您应聘的数据分析师岗位一面安排在12月28日14:00",
    待办: "确认是否参加面试", 截止时间: "2026-12-26 18:00 (Asia/Shanghai)", 提醒时间: "2026-12-25 09:00 (Asia/Shanghai)",
  });
  assert.equal((await interviews.list(saved.id)).length, 0, "nothing is written before Save");

  assert.deepEqual(await notices.save(view.update!.id), { applicationId: saved.id, companyName: "星河科技有限公司", roleName: "数据分析师" });
  assert.equal((await applications.getApplication(saved.id)).status, "interviewing");
  assert.equal((await interviews.list(saved.id))[0]!.scheduledAt, "2026-12-28T06:00:00.000Z");
  assert.equal((await reminders.list(saved.id))[0]!.title, "确认是否参加面试 · 2026-12-26 18:00");
  await notices.save(view.update!.id);
  assert.equal((await interviews.list(saved.id)).length, 1, "a second press saves nothing twice");
});

test("a notice about an unrecorded application adds it, with the names the user completes", async () => {
  const { notices, applications, jobs } = await dialog();
  const text = "【牛客网】您好，青岚网络邀请您参加在线笔试，请于12月27日20:00前完成";
  const first = seen(await notices.check({ text }));
  assert.deepEqual(first.target, { companyName: "", roleName: "" }, "the test platform is not taken for the company");
  assert.equal(first.update, null);
  const second = seen(await notices.check({ text, target: { companyName: "青岚网络", roleName: "测试工程师" } }));
  assert.deepEqual([facts(second)["待办"], facts(second)["截止时间"]], ["完成笔试", "2026-12-27 20:00 (Asia/Shanghai)"]);
  const { applicationId } = await notices.save(second.update!.id);
  const saved = await applications.getApplication(applicationId);
  assert.deepEqual([saved.companyName, saved.roleName, saved.status], ["青岚网络", "测试工程师", "screening"]);
  assert.equal((await jobs.getJd(saved.jdId!)).title, "测试工程师");
});

test("an application is only chosen for the user when it is certain", async () => {
  const { notices, apply } = await dialog();
  const data = await apply("星河科技", "数据分析师");
  await apply("星河科技", "产品经理");
  const open = seen(await notices.check({ text: "【星河科技】邀请您12月28日14:00参加面试" }));
  assert.deepEqual([open.target, open.update], [null, null], "two applications there");
  assert.deepEqual(seen(await notices.check({ text: "【星河科技】邀请您12月28日14:00参加数据分析师岗位的面试" })).target,
    { applicationId: data.id });
  assert.equal(seen(await notices.check({ text: "【星河科技】邀请您12月28日14:00参加算法工程师岗位的面试" })).target, null,
    "a third job there is not one of the two");
  const chosen = seen(await notices.check({ text: "【星河科技】邀请您12月28日14:00参加面试", target: { applicationId: data.id } }));
  assert.ok(chosen.update);
});

test("a changed or canceled interview needs exactly one saved round", async () => {
  const { notices, apply, interview, interviews } = await dialog();
  const saved = await apply("星河科技", "数据分析师", "interviewing");
  const change = { text: "【星河科技】你的面试改到周六上午10点，其他不变" };
  const added = seen(await notices.check(change));
  assert.deepEqual([facts(added)["轮次"], facts(added)["时间"]], ["1", "2026-12-26 10:00"], "nobody recorded the first time");

  const round = await interview(saved.id, "2026-12-25T15:00");
  await notices.save(seen(await notices.check(change)).update!.id);
  const [moved] = await interviews.list(saved.id);
  assert.deepEqual([moved!.id, moved!.scheduledAt], [round.id, "2026-12-26T02:00:00.000Z"]);

  await interview(saved.id, "2026-12-28T15:00", 2);
  assert.deepEqual(await notices.check({ text: "【星河科技】原定的面试取消，抱歉。" }), { recognized: false, doubt: "round" });
  assert.deepEqual(await notices.check({ text: "【星河科技】邀请您12月29日10:00参加二面" }), { recognized: false, doubt: "round" },
    "round two is saved at another time");
});

test("a test in the middle of the interviews adds its deadline; what is behind is left alone", async () => {
  const { notices, apply, applications, reminders } = await dialog();
  const saved = await apply("星河科技", "数据分析师", "interviewing");
  const later = seen(await notices.check({ text: "【星河科技】请于12月27日18:00前完成在线测评" }));
  await notices.save(later.update!.id);
  assert.equal((await applications.getApplication(saved.id)).status, "interviewing");
  assert.equal((await reminders.list(saved.id)).length, 1);
  assert.equal(seen(await notices.check({ text: "【星河科技】你的简历已进入筛选阶段，请耐心等待" })).problem,
    "投递追踪里的状态已经在这之后，不需要更新");
  assert.equal(seen(await notices.check({ text: "【星河科技】原定的面试取消，抱歉。" })).problem,
    "投递追踪里没有这家公司的面试，不需要取消");
});

test("a refusal about how the notice was read goes to the Agent", async () => {
  const { notices, apply, interview } = await dialog();
  const saved = await apply("星河科技", "数据分析师", "interviewing");
  await interview(saved.id, "2026-12-28T14:00");
  assert.equal(seen(await notices.check({ text: "【星河科技】邀请您12月28日14:00参加视频面试" })).problem,
    "投递追踪里已有同一时间的面试（第 1 轮），不需要再次创建");
  assert.equal(seen(await notices.check({
    text: "【青岚网络】邀请您12月29日14:00参加面试", target: { companyName: "星河科技", roleName: "数据分析师" },
  })).problem, "投递追踪里已经有「星河科技 · 数据分析师」，请选择那条投递");
  // The calendar invitation in the mail says ten o'clock.
  const mail = ["发件人：星河科技招聘 <hr@xinghe.example>", "主题：面试邀请", "", "邀请您12月30日14:00参加二面", "",
    "日历邀请", "二面", "开始: 2026-12-30 10:00 (Asia/Shanghai)"].join("\n");
  assert.equal((await notices.check({ text: mail })).recognized, false);
});

test("a chat message with a day counted from today asks the user to check it", async () => {
  const { notices, apply } = await dialog();
  const saved = await apply("星河科技", "数据分析师");
  const view = seen(await notices.check({ text: "你好，周五下午3点来公司面试", target: { applicationId: saved.id } }));
  assert.equal(facts(view)["原文中的时间"], "周五下午3点来公司面试", "it is somebody else's message");
  assert.ok(view.update!.warnings.some((item) => /按今天推算/u.test(item)));
});

test("a time for a round saved without one completes that round", async () => {
  const { notices, apply, interview, interviews } = await dialog();
  const saved = await apply("星河科技", "数据分析师", "interviewing");
  const round = await interview(saved.id, null);
  const view = seen(await notices.check({ text: "【星河科技】邀请您12月28日14:00参加视频面试" }));
  assert.equal(view.problem, null);
  await notices.save(view.update!.id);
  const rounds = await interviews.list(saved.id);
  assert.deepEqual(rounds.map((item) => [item.id, item.scheduledAt]), [[round.id, "2026-12-28T06:00:00.000Z"]]);
});

test("a notice that changes nothing says why, and an older result cannot be saved", async () => {
  const { notices, apply } = await dialog();
  await apply("星河科技", "数据分析师", "rejected");
  await apply("云海科技");
  const closed = seen(await notices.check({ text: "【星河科技】很遗憾，您未能进入下一轮。" }));
  assert.equal(closed.update, null);
  assert.equal(closed.problem, "投递追踪里已经是这个状态，没有需要更新的内容");
  const old = seen(await notices.check({ text: "【云海科技】很遗憾，您未能进入下一轮。" }));
  await notices.check({ text: "您好" });
  await assert.rejects(notices.save(old.update!.id), /重新检查/u);
});
