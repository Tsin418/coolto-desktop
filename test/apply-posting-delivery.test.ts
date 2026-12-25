import assert from "node:assert/strict";
import { test } from "node:test";

import { fillNamingRule } from "../src/apply/naming-rule.js";
import { emailsInPosting, payInPosting, readPostingDelivery } from "../src/apply/posting-delivery.js";

const DAY = "2026-12-24";
const read = (text: string) => readPostingDelivery(text, DAY);

test("the address resumes go to is read, and one for complaints is not", () => {
  assert.equal(read("请将简历发送至 hr@xinghe.com").email, "hr@xinghe.com");
  assert.equal(read("简历投递：campus＠xinghe.com.cn（注明岗位）").email, "campus@xinghe.com.cn");
  assert.equal(read("举报邮箱：jubao@xinghe.com\n投递邮箱：talent@xinghe.com").email, "talent@xinghe.com");
  assert.equal(read("Privacy questions: privacy@acme.com").email, null);
  assert.equal(read("商务合作 bd@acme.com\nApply: send your resume to jobs@acme.io").email, "jobs@acme.io");
  assert.equal(read("负责产品设计").email, null);
  assert.deepEqual(emailsInPosting("a@x.com，b@y.cn 或 A@x.com"), ["a@x.com", "b@y.cn"]);
});

test("the wording asked for in the subject and in the file name is read", () => {
  const cases: Array<[string, string | null, string | null]> = [
    ["邮件标题：姓名-学校-应聘岗位", "姓名-学校-应聘岗位", null],
    ["请将简历发至 hr@a.com，邮件主题请注明“应聘岗位+姓名”。", "应聘岗位+姓名", null],
    ["邮件标题及简历命名格式：姓名+学校+专业+岗位", "姓名+学校+专业+岗位", "姓名+学校+专业+岗位"],
    ["标题格式为【姓名+岗位+到岗时间】", "姓名+岗位+到岗时间", null],
    ["简历请命名为“姓名_岗位名称”，否则不予受理", null, "姓名_岗位名称"],
    ["附件命名：学校-专业-姓名（如：北大-中文-张三）", null, "学校-专业-姓名"],
    ["请以“姓名+岗位”为邮件标题投递", "姓名+岗位", null],
    ["请以“姓名-岗位”命名简历", null, "姓名-岗位"],
    ["邮件主题请写明应聘职位", "应聘职位", null],
    ["Send your CV with the subject line \"Your name - Job title\"", "Your name - Job title", null],
    ["邮箱：hr@a.cn 主题：【应聘】姓名+岗位+最快到岗时间", "【应聘】姓名+岗位+最快到岗时间", null],
    ["邮件标题请以“姓名+应聘岗位+信息来源”命名，简历以PDF附件形式发送", "姓名+应聘岗位+信息来源", null],
    ["请将简历（命名为：姓名-学校-专业-年级）发送到 a@b.cn，标题同简历名", "姓名-学校-专业-年级", "姓名-学校-专业-年级"],
    ["邮件标题：姓名-岗位，截止日期：2027-01-10", "姓名-岗位", null],
    ["文件名：姓名+岗位.pdf", null, "姓名+岗位"],
    ["请在邮件主题中注明应聘岗位、姓名及期望工作地点", "应聘岗位、姓名及期望工作地点", null],
    ["邮件标题：【应聘岗位】姓名-学校-年级-可实习时长", "【应聘岗位】姓名-学校-年级-可实习时长", null],
    ["标题：姓名_学校_岗位_最快入职时间，例如 张三_清华_产品_下周", "姓名_学校_岗位_最快入职时间", null],
    ["邮件标题：姓名-学校-岗位 例：张三-清华-产品", "姓名-学校-岗位", null],
    ["邮件及附件请命名为：姓名—应聘岗位—工作年限", "姓名—应聘岗位—工作年限", "姓名—应聘岗位—工作年限"],
    ["Send your resume to jobs@a.io with the subject \"[Position] - [Full Name]\".", "[Position] - [Full Name]", null],
    ["Email subject: Name_Position_Location", "Name_Position_Location", null],
    ["The subject line should be clear and include your name", null, null],
    ["负责公司邮件标题的 A/B 测试，提升打开率", null, null],
    ["标题党勿扰，岗位要求：本科及以上学历", null, null],
  ];
  for (const [text, subject, file] of cases) {
    const result = read(text);
    assert.equal(result.mailSubject, subject, text);
    assert.equal(result.attachmentName, file, text);
  }
});

test("only the last day to apply is a deadline", () => {
  assert.equal(read("简历投递截止日期：2027年1月15日").deadline, "2027-01-15");
  assert.equal(read("网申截止时间 1月10日24:00").deadline, "2027-01-10");
  assert.equal(read("请于12月31日前投递简历").deadline, "2026-12-31");
  assert.equal(read("Application deadline: January 20, 2027").deadline, "2027-01-20");
  assert.equal(read("Please apply by 5 February 2027").deadline, "2027-02-05");
  assert.equal(read("Applications close on March 1, 2027.").deadline, "2027-03-01");
  assert.equal(read("报名时间：即日起至2027年1月10日").deadline, "2027-01-10");
  assert.equal(read("面向2027届毕业生，网申截止时间：2027年1月31日").deadline, "2027-01-31");
  assert.equal(read("毕业时间：2026年9月1日至2027年8月31日，投递截止时间：2027年1月31日").deadline, "2027-01-31");
  assert.equal(read(`${"负责产品设计 ".repeat(200)}简历投递截止日期：2027年1月15日`).deadline, "2027-01-15", "a posting may be one long line");
  assert.equal(read("Closing date: 15 Jan 2027").deadline, "2027-01-15");
  assert.equal(read("网申通过者参加笔试，1月8日前完成").deadline, null);
  assert.equal(read("投递后 3 天内通知，入职时间截止 2027年7月1日").deadline, null);
  assert.equal(read("2027年7月1日前可入职").deadline, null);
  assert.equal(read("面试时间：1月8日").deadline, null);
  assert.equal(read("发布日期：2026-12-01").deadline, null);
});

test("the pay is read in the words of the posting", () => {
  assert.equal(payInPosting("产品经理\n25-40K·15薪\n北京"), "25-40K·15薪");
  assert.equal(payInPosting("薪资范围：20k-35k"), "20k-35k");
  assert.equal(payInPosting("服务超过 10-50万 名用户，覆盖全国三百多个城市的线下门店，并且持续增长中，我们希望你能加入，一起把产品做得更好"), null);
  assert.equal(payInPosting("负责产品设计"), null);
});

test("a naming rule is filled in, and what is unknown stays visible", () => {
  assert.deepEqual(fillNamingRule("姓名+学校+岗位", { name: "林溪", school: "复旦大学", role: "产品经理" }),
    { text: "林溪-复旦大学-产品经理", missing: [] });
  assert.deepEqual(fillNamingRule("应聘岗位_姓名_到岗时间", { name: "林溪", role: "产品经理" }),
    { text: "产品经理_林溪_[到岗时间]", missing: ["到岗时间"] });
  const filled = (rule: string) => fillNamingRule(rule, { name: "林溪", role: "产品经理", city: "上海" }).text;
  assert.equal(filled("【应聘岗位】姓名"), "【产品经理】林溪", "these brackets belong to the subject");
  assert.equal(filled("[Position] - [Full Name]"), "产品经理 - 林溪", "these only mark what to fill in");
  assert.equal(filled("应聘职位和姓名"), "产品经理-林溪");
  assert.equal(filled("应聘岗位、姓名及工作地点"), "产品经理-林溪-上海");
  assert.equal(filled("应聘XX岗位+姓名"), "产品经理-林溪");
  assert.deepEqual(fillNamingRule("应聘岗位编号-姓名", { name: "林溪", role: "产品经理" }).missing, ["应聘岗位编号"]);
});

test("a long posting is read without holding the app up", () => {
  const texts = [" ".repeat(50_000), "截止1月1日 ".repeat(6_000), "1月".repeat(25_000), "邮件标题：请写 ".repeat(5_000)];
  for (const text of texts) {
    const start = performance.now();
    read(text);
    assert.ok(performance.now() - start < 700, JSON.stringify(text.slice(0, 12)));
  }
});

test("pay by the day or the hour is read as pay, an allowance for meals is not", () => {
  for (const [line, pay] of [
    ["薪资：200-300元/天", "200-300元/天"], ["实习薪资 150/天", "实习薪资 150/天"], ["日薪200元", "日薪200元"],
    ["200元/天，每周4天", "200元/天"], ["25-30 元/小时", "25-30 元/小时"], ["岗位：测试 | 300元/天 | 本科", "300元/天"],
  ]) assert.equal(payInPosting(line!), pay, line);
  assert.equal(payInPosting("餐补 30元/天"), null);
  assert.equal(payInPosting("接口调用 500/天"), null);
});

test("an allowance for meals is not taken for the pay of an intern", () => {
  assert.equal(payInPosting("福利：餐费补贴：50元/天"), null);
  assert.match(payInPosting("薪资：200元/天") ?? "", /200元\/天/u);
});

test("an English posting that quotes the subject gets the applicant's name in it", () => {
  for (const text of [
    'Email us at jobs@fernway.example with the subject "Product Lead application - your name".',
    'Send your CV to jobs@fernway.example with subject \u201cProduct Lead application - your name\u201d',
    'Please use the subject "Product Lead application - your name" when you write to us.',
    "Apply by email, using the subject line 'Product Lead application - your name'.",
  ]) {
    const subject = readPostingDelivery(text, DAY, "Product Lead at Fernway Health").mailSubject;
    assert.equal(subject, "Product Lead application - your name", text);
    assert.equal(fillNamingRule(subject!, { name: "Maya Okafor" }).text, "Product Lead application - Maya Okafor");
  }
  assert.equal(read('Apply with the subject "Product Lead application".').mailSubject, "Product Lead application");
  // Not about applying, or a fixed word that filling in would change: left for the user.
  assert.equal(read('For accommodation requests, write with the subject "Access - your name".').mailSubject, null);
  assert.equal(read('Use the subject "Application for the Designer role - your name".').mailSubject, null);
  assert.equal(read("We work with the subject matter experts of the team.").mailSubject, null);
});

test("a quoted subject keeps its apostrophe, and a quoted word about something else is no subject", () => {
  assert.equal(read("Apply with the subject 'Women's Health PM - your name'.").mailSubject,
    "Women's Health PM - your name");
  assert.equal(read("Apply with the subject \u2018Women\u2019s Health PM - your name\u2019.").mailSubject,
    "Women\u2019s Health PM - your name");
  assert.equal(read('We work with the subject "matter" experts daily.').mailSubject, null);
  assert.equal(read('Candidates with the subject "Mathematics" in their degree are preferred.').mailSubject, null);
  assert.equal(read("Send your CV with the subject 'Marketing Intern'.").mailSubject, "Marketing Intern");
  assert.equal(read('Email jobs@a.com with "PM - your name" in the subject line.').mailSubject, "PM - your name");
  assert.equal(read('Put "Data Intern | Full Name" in the email subject.').mailSubject, "Data Intern | Full Name");
  assert.equal(read('Put "Job Ref 123" in the subject line.').mailSubject, null);
});
