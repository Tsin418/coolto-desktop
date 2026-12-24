import assert from "node:assert/strict";
import test from "node:test";

import { readOfferTerms } from "../src/inbox-signals/notice-offer.js";

const read = (text: string) => readOfferTerms(text, "2026-12-24");

test("the common ways of writing pay are read as they stand", () => {
  assert.deepEqual(read("25k*15"), { salary: 25_000, salaryPeriod: "month", salaryMonths: 15 });
  assert.deepEqual(read("薪资：25K × 14"), { salary: 25_000, salaryPeriod: "month", salaryMonths: 14 });
  assert.deepEqual(read("月薪 25,000 元，15 薪"),
    { salary: 25_000, salaryPeriod: "month", currency: "CNY", salaryMonths: 15 });
  assert.deepEqual(read("年薪 30 万"), { salary: 300_000, salaryPeriod: "year" });
  assert.deepEqual(read("base 180k USD"), { salary: 180_000, salaryPeriod: "year", currency: "USD" });
  assert.deepEqual(read("月薪 HK$45,000"), { salary: 45_000, salaryPeriod: "month", currency: "HKD" });
});

test("a figure that does not say its period leaves the period open", () => {
  assert.deepEqual(read("HK$45,000"), { salary: 45_000, currency: "HKD" });
  assert.deepEqual(read("薪资 25000"), { salary: 25_000 });
});

test("a total package is kept as one and never turned into a salary", () => {
  assert.deepEqual(read("总包 40 万"), { totalPackage: 400_000 });
  assert.deepEqual(read("月薪 20k，总包 40万"),
    { salary: 20_000, salaryPeriod: "month", totalPackage: 400_000 });
});

test("a whole notice gives bonus, city and first day beside the pay", () => {
  assert.deepEqual(read(
    "【星河科技】我们决定录用您为前端工程师。月薪 25,000 元，15 薪，签字费 3 万元，年终奖 2 个月。" +
    "工作地点：深圳南山区，入职日期：2027年1月5日。请于12月30日前回复。",
  ), {
    salary: 25_000, salaryPeriod: "month", currency: "CNY", salaryMonths: 15,
    bonus: "签字费 3 万元；年终奖 2 个月", city: "深圳", startDate: "2027-01-05",
  });
  assert.deepEqual(read(
    "We are pleased to offer you the role. Base salary: USD 180,000 per year plus a sign-on bonus of $20,000. " +
    "Location: Singapore. Your start date is January 11, 2027.",
  ), {
    salary: 180_000, salaryPeriod: "year", currency: "USD", bonus: "a sign-on bonus of $20000",
    city: "Singapore", startDate: "2027-01-11",
  });
});

test("numbers that are no pay are not read", () => {
  for (const text of [
    "岗位编号 J25000", "岗位编号：250001", "联系电话 13800138000", "薪资问题请致电 13800138000",
    "公司成立于 2015 年，规模 10000 人", "公司刚完成 2 亿元融资，服务 5000万 用户",
    "违约金 20000 元", "实习薪资 200-300 元/天", "薪资 20k-30k", "试用期 3 个月，2026 年 12 月发放",
    "薪资 12 月调整", "面试地点：北京市海淀区 8 号楼 1205",
  ]) assert.deepEqual(read(text), {}, text);
});

test("bases for insurance, allowances and a bonus in brackets do not hide or replace the pay", () => {
  const today = "2026-12-24";
  assert.deepEqual(readOfferTerms("月薪 25000 元（税前）。公积金基数 25000 元", today),
    { salary: 25000, salaryPeriod: "month", currency: "CNY" });
  assert.equal(readOfferTerms("五险一金缴纳基数 8000 元，月薪 20000 元", today).salary, 20000);
  assert.equal(readOfferTerms("月薪 20000 元，房补 3000 元", today).salary, 20000);
  assert.equal(readOfferTerms("月薪 25000 元，薪资 25000 元", today).salaryPeriod, "month");
  const total = readOfferTerms("总包约 45 万（含签字费 5 万）", today);
  assert.equal(total.totalPackage, 450000);
  assert.equal(total.bonus, "签字费 5 万");
  assert.equal(total.salary, undefined);
});

test("pay by the day or the hour is read as such", () => {
  assert.deepEqual(read("实习薪资 300 元/天"), { salary: 300, salaryPeriod: "day", currency: "CNY" });
  assert.deepEqual(read("薪资：200/天"), { salary: 200, salaryPeriod: "day" });
  assert.deepEqual(read("时薪 60 元"), { salary: 60, salaryPeriod: "hour", currency: "CNY" });
  assert.deepEqual(read("日薪 250 元，房补 50 元/天，餐补 30 元/天"),
    { salary: 250, salaryPeriod: "day", currency: "CNY", bonus: "房补 50 元/天；餐补 30 元/天" });
  assert.deepEqual(read("实习工资每天 180 元"), { salary: 180, salaryPeriod: "day", currency: "CNY" });
  assert.deepEqual(read("The pay is $35 per hour"), { salary: 35, salaryPeriod: "hour", currency: "USD" });
});

test("probation days, allowances and fines by the day are no pay", () => {
  for (const text of [
    "试用期 90 天", "试用期3个月，每周到岗4天", "每天工作 8 小时", "房补 1500 元/月", "餐补 30 元/天", "提供住宿补贴 100 元/天",
    "另有餐补，50 元/天", "每天 40 元的午餐", "迟到每次扣 50 元/天", "时薪 60-80 元", "周末加班 300 元/天", "5天/周，8小时/天",
    "竞业补偿 300 元/天", "项目奖金 200 元/天", "全勤奖 50 元/天", "体检 200 元/天", "房租 60 元/天", "差旅报销 400 元/天", "服装押金 100 元/天",
    "Parking costs $40 per day", "a signing bonus of $500 per day of training",
  ]) assert.equal(read(text).salary, undefined, text);
});

test("the pay stays when something else by the day stands beside it", () => {
  const day = { salary: 200, salaryPeriod: "day", currency: "CNY" };
  assert.deepEqual(read("实习工资 200 元/天（含餐补 20 元/天）"), { ...day, bonus: "含餐补 20 元/天" });
  assert.deepEqual(read("实习工资 200 元/天，全勤奖 50 元/天"), day);
  assert.deepEqual(read("公司不提供住宿，日薪 200 元"), day);
  assert.deepEqual(read("月薪 20000 元，离职后竞业补偿 300 元/天"), { salary: 20_000, salaryPeriod: "month", currency: "CNY" });
  assert.deepEqual(read("薪资 200 元一天"), day);
  assert.deepEqual(read("Your daily rate is HK$900 a day with a meal allowance of HK$100 per day."),
    { salary: 900, salaryPeriod: "day", currency: "HKD", bonus: "with a meal allowance of HK$100 per day." });
});
