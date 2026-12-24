import assert from "node:assert/strict";
import test from "node:test";

import type { NoticeCheckView } from "../src/desktop/shared/types/notices.js";
import { noticeDialog } from "./support/notice-tracker.js";

const OFFER = "【星河科技】张同学，我们决定录用您为数据分析师。月薪 25,000 元，15 薪，签字费 3 万元。" +
  "工作地点：深圳，入职日期：2027年1月5日。请于12月30日前回复。";
const read = (view: NoticeCheckView) => {
  assert.ok(view.recognized && view.update && view.offer, JSON.stringify(view));
  return { id: view.update.id, ...view.offer };
};

test("an offer notice lists its terms and saving writes them into the application", async () => {
  const value = await noticeDialog();
  const saved = await value.apply("星河科技", "数据分析师", "interviewing");
  const { id, values, periodUnknown } = read(await value.notices.check({ text: OFFER }));
  assert.equal(periodUnknown, false);
  assert.deepEqual([values.salary, values.salaryPeriod, values.salaryMonths, values.currency, values.bonus,
    values.city, values.startDate, values.replyBy, values.totalPackage],
  [25_000, "month", 15, "CNY", "签字费 3 万元", "深圳", "2027-01-05", "2026-12-30", null]);
  assert.equal((await value.applications.getApplication(saved.id)).offer, null, "nothing before the user saves");

  await value.notices.save(id, { ...values, city: "广州" });
  const after = await value.applications.getApplication(saved.id);
  assert.equal(after.status, "offer");
  assert.equal(after.offer?.city, "广州");
  assert.equal((await value.reminders.list(saved.id))[0]!.dueAt !== undefined, true);
});

test("a later offer letter fills in what an application with an offer did not have", async () => {
  const value = await noticeDialog();
  const saved = await value.apply("星河科技", "数据分析师", "offer");
  const { id, values, periodUnknown } = read(await value.notices.check({
    text: "【星河科技】录用通知：您的数据分析师岗位薪资 HK$45,000。",
  }));
  assert.deepEqual([periodUnknown, values.salary, values.currency], [true, 45_000, "HKD"]);
  await value.notices.save(id, values);
  assert.equal((await value.applications.getApplication(saved.id)).offer?.salary, 45_000);
});

test("a last day the user changed leaves no reminder for the old one", async () => {
  const value = await noticeDialog();
  const saved = await value.apply("星河科技", "数据分析师", "interviewing");
  const { id, values } = read(await value.notices.check({ text: OFFER }));
  await value.notices.save(id, { ...values, replyBy: "2027-01-04" });
  assert.deepEqual(await value.reminders.list(saved.id), []);
  assert.equal((await value.applications.getApplication(saved.id)).offer?.replyBy, "2027-01-04");
});

test("the time to report for the first day does not stop an offer from being read", async () => {
  const value = await noticeDialog();
  await value.apply("星河科技", "数据分析师", "interviewing");
  const { values } = read(await value.notices.check({
    text: "【星河科技】录用通知：数据分析师岗位，年薪 30 万。报到时间：2027年1月5日 9:00。",
  }));
  assert.deepEqual([values.salary, values.salaryPeriod, values.startDate], [300_000, "year", "2027-01-05"]);
});
