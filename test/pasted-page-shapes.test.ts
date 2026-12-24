import assert from "node:assert/strict";
import test from "node:test";

import { payInPosting } from "../src/apply/posting-delivery.js";
import { fromHtmlFormat } from "../src/desktop/main/jd-library/pasted-source.js";
import { repeatsSeed, seedFromText } from "../src/desktop/renderer/src/paste-job/paste-seed.js";
import { readPastedPage } from "../src/jd/page/pasted-page.js";

/** Made-up pages whose shape once saved the wrong job, lost the description or held the window still. */
const lines = (...all: string[]) => all.join("\n");
const duties = ["岗位职责：", "1. 负责订单系统", "任职要求：", "1. 熟悉 Java，三年经验"];
const menu = ["首页", "职位", "公司", "登录"];

test("the job chosen beside a list is taken, not the first of the list", () => {
  const found = readPastedPage(lines("Home", "My Network", "Jobs", "Messaging", "Backend Engineer", "Harbor Labs", "Munich, Germany",
    "Senior Data Engineer", "Fieldmoss Robotics", "Berlin, Germany", "Fieldmoss Robotics", "Share", "Senior Data Engineer",
    "Berlin, Germany · 2 weeks ago", "Apply", "About the job", "Build pipelines.", "Requirements", "- 5 years SQL"));
  assert.deepEqual([found?.title, found?.company, found?.location], ["Senior Data Engineer", "Fieldmoss Robotics", "Berlin, Germany"]);
  assert.ok(!found!.rawText.includes("Harbor Labs") && !found!.rawText.includes("Backend Engineer"));
});

test("another job advertised above does not lend its name or pay", () => {
  const found = readPastedPage(lines(...menu, "急招 销售经理 8-10K", "Java开发工程师", "20-30K", "上海", "职位描述", ...duties, "相似职位"));
  assert.deepEqual([found?.title, payInPosting(found!.rawText)], ["Java开发工程师", "20-30K"]);
  assert.ok(!found!.rawText.includes("销售经理"));
});

test("a role named under the title is not the title", () => {
  const found = readPastedPage(lines(...menu, "高级产品经理", "30-50K", "北京", "汇报对象", "产品总监", "北京", "职位描述", ...duties, "相似职位"));
  assert.equal(found?.title, "高级产品经理");
});

test("tabs above a job do not end it before it starts", () => {
  const found = readPastedPage(lines(...menu, "Java开发工程师", "20-30K", "上海", "职位描述", "公司介绍", "相似职位",
    "职位描述", ...duties, "公司介绍", "青橙软件", "相似职位", "前端开发工程师", "10-12K"));
  assert.ok(found!.rawText.includes("熟悉 Java"));
  assert.ok(!found!.rawText.includes("相似职位") && !found!.rawText.includes("前端开发工程师"));
});

test("a closed job says so and takes no description from the jobs below it", async () => {
  const text = lines(...menu, "该职位已停止招聘", "高级前端开发工程师", "25-40K", "上海", "相似职位", "运维工程师", "18-25K",
    "职位描述", ...duties);
  const seed = await seedFromText(text, async () => null);
  assert.equal(seed?.closed, "该职位已停止招聘");
  assert.equal(seed.fields?.title, "高级前端开发工程师");
  assert.ok(!seed.rawText.includes("运维工程师") && !seed.rawText.includes("订单系统"));
});

test("a page in traditional characters is read", () => {
  const found = readPastedPage(lines("首頁", "職位", "公司", "登入", "資深後端工程師", "台北市", "應徵", "工作內容", "1. 設計訂單系統",
    "條件要求", "1. 熟悉 Go", "公司介紹", "海月科技是一家電商公司。", "其他工作", "前端工程師", "山風數位"));
  assert.equal(found?.title, "資深後端工程師");
  assert.ok(found.rawText.includes("熟悉 Go") && !found.rawText.includes("前端工程師"));
});

test("a duty is not an employer, a remote job has its place and Hong Kong dollars are pay", () => {
  const intern = readPastedPage(lines(...menu, "产品实习生", "200-250/天", "远程", "职位描述", "岗位职责", "1、协助产品经理整理需求",
    "任职要求", "1、每周到岗 3 天", "公司主页", "竹影传媒", "相似职位"));
  assert.deepEqual([intern?.company === "1、协助产品经理整理需求", intern?.location], [false, "远程"]);
  assert.equal(payInPosting("Salary: HK$22,000 - HK$28,000 per month"), "HK$22,000 - HK$28,000 per month");
});

test("a very long paste is left alone at once", async () => {
  const began = performance.now();
  for (const text of ["公司\t".repeat(200_000), "短行\n".repeat(300_000)]) {
    assert.equal(await seedFromText(text, async () => null), undefined);
  }
  assert.ok(performance.now() - began < 1_000);
});

test("an address cut off with the notes of the clipboard is not believed", () => {
  assert.equal(fromHtmlFormat(Buffer.from("Version:0.9\r\nSourceURL:https://jobs.example.com/positions/2026")), undefined);
});

test("the same page pasted again is told apart from a name or a link pasted into a field", () => {
  const seed = { rawText: "测试工程师\n任职要求", original: "首页\n测试工程师\n任职要求" };
  assert.ok(repeatsSeed(seed, "首页\r\n测试工程师\r\n任职要求\r\n"));
  assert.ok(!repeatsSeed(seed, "青橙软件"));
  assert.ok(!repeatsSeed({ rawText: "https://jobs.example.com/a/1234" }, "https://jobs.example.com/a/1234"));
  assert.ok(!repeatsSeed(undefined, "首页\n测试工程师"));
});
