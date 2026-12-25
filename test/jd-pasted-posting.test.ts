import assert from "node:assert/strict";
import test from "node:test";

import { findDuplicateJd, namesCompany } from "../src/jd/duplicates.js";
import { readJdTextHints, splitRequirementLines } from "../src/jd/requirement-lines.js";

const lines = (text: string) => {
  const { required, preferred } = splitRequirementLines(text);
  return [...required, ...preferred];
};
const names = (text: string) => {
  const { title = "", company = "", location = "" } = readJdTextHints(text);
  return [title, company, location];
};

// Copied pages carry no labels: the title stands beside pay, city and years.
test("title and place are read from the lines of short facts around them", () => {
  for (const [text, title, place] of [
    ["数据分析师 25-40K·15薪\n深圳·南山区 3-5年 本科\n收藏\n立即沟通", "数据分析师", "深圳·南山区"],
    ["高级产品经理\n20k-35k·14薪 / 上海 / 经验3-5年 / 本科及以上 / 全职", "高级产品经理", "上海"],
    ["财务主管 【北京-朝阳区】 15-20k·13薪", "财务主管", "北京-朝阳区"],
    ["🔥急招｜短视频编导｜杭州\n💰 12-18K", "短视频编导", "杭州"],
    ["诚聘行政助理一名\n月薪6000-8000元", "行政助理", ""],
    ["李先生 招聘经理\n行政主管\n8-12K 天津·和平区", "行政主管", "天津·和平区"],
    ["Backend Engineer, Payments\nLondon, UK\nApply", "Backend Engineer, Payments", "London, UK"],
    ["Marketing Coordinator (12-month contract)\nVancouver, BC, Canada", "Marketing Coordinator (12-month contract)", "Vancouver, BC, Canada"],
    ["岗位名称\t工作地点\t招聘人数\n数据治理工程师\t北京\t2", "数据治理工程师", "北京"],
    ["我们在找产品总监，base上海，年薪80-120w", "产品总监", "上海"],
  ] as const) assert.deepEqual(names(text), [title, "", place], text);
});

test("the employer is taken from a label, a registered name, or two mentions", () => {
  for (const [text, company] of [
    ["后端工程师\n工商信息\n公司名称\n深圳青橙数科有限公司", "深圳青橙数科有限公司"],
    ["后端工程师\n武汉凌波装备有限公司 查看所有职位\n© 2026 北京某某网络技术有限公司", "武汉凌波装备有限公司"],
    ["招聘｜山岚文化招新媒体编辑\n山岚文化是一家做城市内容的工作室", "山岚文化"],
    ["Northwind Harbor\nShare\nSenior Data Engineer\nAbout the job\nAt Northwind Harbor, we help ports.", "Northwind Harbor"],
    ["Data Engineer\nAbout Fernhill\nFernhill makes accounting simple.", "Fernhill"],
    ["Subject: Staff iOS Engineer at Larkfield\nI look after hiring at Larkfield.", "Larkfield"],
  ] as const) assert.equal(names(text)[1], company, text);
});

test("the employer beside the title in the first line is taken when it can be nothing else", () => {
  for (const [text, title, company] of [
    ["【后端开发工程师】蓝鲸科技\n岗位职责：\n- 写代码", "后端开发工程师", "蓝鲸科技"],
    ["【后端开发工程师】蓝鲸科技 深圳 20-35K\n岗位职责：\n- 写代码", "后端开发工程师", "蓝鲸科技"],
    ["【急招】后端开发工程师 - 北京智源科技\n岗位职责：\n- 写代码", "后端开发工程师", "北京智源科技"],
    ["后端开发工程师-蓝鲸科技\n岗位职责：\n- 写代码", "后端开发工程师", "蓝鲸科技"],
    ["蓝鲸科技 | 后端开发工程师\n岗位职责：\n- 写代码", "后端开发工程师", "蓝鲸科技"],
    ["Backend Engineer - Larkfield Technologies\nRequirements:\n- Go", "Backend Engineer", "Larkfield Technologies"],
  ] as const) assert.deepEqual(names(text).slice(0, 2), [title, company], text);
  for (const text of [
    "后端开发工程师 - 抖音电商\n岗位职责：\n- 写代码", "后端开发工程师 - 基础架构部\n岗位职责：\n- 写代码", "【后端开发工程师】深圳\n岗位职责：\n- 写代码",
    "【北京】后端开发工程师\n岗位职责：\n- 写代码", "【后端开发工程师】急招\n岗位职责：\n- 写代码", "后端开发工程师 - 2026届校招\n岗位职责：\n- 写代码",
    "【后端开发工程师】研发中心\n岗位职责：\n- 写代码", "【后端开发工程师】20-35K 本科\n岗位职责：\n- 写代码",
  ]) assert.equal(names(text)[1], "", text);
});

// A wrong company ends up in an application; an empty field is only filled in.
test("what could be anything stays empty", () => {
  for (const [text, field] of [
    ["Java工程师\n上海某人力资源有限公司\n代招：某支付公司", 1],
    ["Payroll Manager\nHarrow Talent Partners Ltd\nOur client, a growing retailer, needs you.", 1],
    ["采购经理\n青岛蔚岚海洋装备有限公司\n青岛蔚岚集团", 1],
    ["Account Executive\nSales · Denver, CO\nSales is the heart of our company.", 1],
    ["某头部车企招聘产品总监", 1], ["上海招聘Java工程师\n在上海办公", 1],
    ["云杉仓配 产品中心招聘\n高级产品经理", 1], ["公司：我们是一家快速成长的公司", 1], ["Products\nCompany\nCareers", 1],
    ["前端开发工程师\n后端开发工程师\n均在成都办公", 0], ["一、前端开发工程师 2 名\n二、测试工程师 1 名", 0],
    ["岗位名称：前端开发\n岗位名称：后端开发", 0], ["Role: You will work with many teams.", 0],
    ["活动运营 10-15K\n用户运营经理 20-30K", 0], ["北京\n上海\n广州", 2],
  ] as const) assert.equal(names(text)[field], "", text);
});

test("a decimal is not a list number, unless the list counts on from it", () => {
  assert.deepEqual(lines("Requirements:\nSQL\n2.5 years of support experience"), ["SQL", "2.5 years of support experience"]);
  assert.deepEqual(lines("要求：\n- 1.5年以上管理经验"), ["1.5年以上管理经验"]);
  assert.deepEqual(lines("任职要求：\n1.3年以上开发经验\n2.熟悉总线\n3.2年以上量产经验"), ["3年以上开发经验", "熟悉总线", "2年以上量产经验"]);
});

test("a posting in one line, with emoji, in a table or wrapped by a mail keeps its items", () => {
  assert.deepEqual(lines("后端 20-35K 岗位职责：1、设计订单系统；2、处理故障。任职要求：1、本科学历；2、有经验者优先。福利待遇：餐补"),
    ["设计订单系统", "处理故障。", "本科学历", "有经验者优先。"]);
  assert.deepEqual(lines("💼 工作内容\n✅ 完成脚本\n🙋 任职要求\n1️⃣ 熟悉剪映\n🎁 福利待遇\n🌟 双休"), ["完成脚本", "熟悉剪映"]);
  assert.deepEqual(lines("岗位职责\t1、制定标准；2、维护平台。\n任职要求\t硕士学历"), ["制定标准", "维护平台。", "硕士学历"]);
  assert.deepEqual(lines("What we're looking for:\n- iOS experience, ideally in an app with more than a million\n  users\n- Swift"),
    ["iOS experience, ideally in an app with more than a million users", "Swift"]);
  assert.deepEqual(lines("岗位职责 Responsibilities\n- 编写用例\n任职要求 Requirements\n- 英语流利"), ["编写用例", "英语流利"]);
});

test("buttons, signatures and facts of the page do not become requirements", () => {
  assert.deepEqual(lines("职位描述\nSQL\nPython\n岗位职责：\n1、专题分析\n王女士 刚刚活跃\n青橙数科 · 招聘主管\n公司介绍\n成立于 2016 年"), ["专题分析"]);
  assert.deepEqual(lines("职位要求\n1、熟悉 Vue\n投递\n相关职位\n后端开发工程师"), ["熟悉 Vue"]);
  assert.deepEqual(lines("任职要求：\n熟悉金蝶软件\n其他信息\n语言要求：不限\n企业信息\n100-499人"), ["熟悉金蝶软件"]);
  assert.deepEqual(lines("What You'll Bring\n• A portfolio\n$95,000 - $120,000 a year\nTidewell is an equal opportunity employer.\nApply for this job"), ["A portfolio"]);
  assert.deepEqual(lines("任职要求：\n硬实力：\n1、项目管理经验\n软实力：\n1、善于协调"), ["项目管理经验", "善于协调"]);
});

test("a posting without bullets, and a last line that still asks for something, are kept", () => {
  assert.deepEqual(lines("职责描述：\n负责总账核算\n组织年度审计\n任职要求：\n中级会计师"), ["负责总账核算", "组织年度审计", "中级会计师"]);
  assert.deepEqual(lines("任职要求：\n1、熟悉 Go\n有互联网经验者优先"), ["熟悉 Go", "有互联网经验者优先"]);
  assert.deepEqual(lines("职位描述\n负责低代码编辑器\n职位要求\n熟悉 Vue"), ["负责低代码编辑器", "熟悉 Vue"]);
});

test("the same job is recognised under the short and the registered name, and on another day", () => {
  const text = "岗位职责：\n1、日报\n2、看板\n任职要求：\n1、SQL";
  const saved = [{ id: "a", title: "数据分析师", company: "青橙数科", rawText: `王女士 刚刚活跃\n${text}`, sourceUrl: null }];
  const other = { title: "数据分析师", company: null, rawText: "别的文字", sourceUrl: null };
  assert.equal(findDuplicateJd({ ...other, company: "深圳青橙数科有限公司" }, saved)?.reason, "same_title_company");
  assert.equal(findDuplicateJd({ ...other, company: "Acme" }, [{ ...saved[0]!, company: "Acme, Ltd." }])?.reason, "same_title_company");
  assert.equal(findDuplicateJd({ ...other, rawText: `王女士 3日内活跃\n${text}` }, saved)?.reason, "same_text");
  assert.equal(findDuplicateJd({ ...other, title: "数据工程师", rawText: `3日内活跃\n${text}` }, saved), null);
  assert.equal(findDuplicateJd({ ...other, company: "青橙文化" }, saved), null);
});

test("a hostile posting does not hold up the window", () => {
  for (const unit of ["招聘", "1、", "a ", "（", "公司：", "Aa ", "**", "- ", "· ", "20-35K ", "北京/", "A-"]) {
    const text = unit.repeat(Math.ceil(50_000 / unit.length));
    const started = Date.now();
    splitRequirementLines(text);
    readJdTextHints(text);
    readJdTextHints(text.replaceAll(/(.{80})/gu, "$1\n"));
    assert.ok(Date.now() - started < 1500, `${unit}: ${Date.now() - started} ms`);
  }
});

// The city was cut off both names, so every "…银行" and every "…大学" was one employer.
test("employers that differ in their city are two employers", () => {
  const jd = (company: string, rawText = company) => ({ id: company, title: "客户经理", company, rawText, sourceUrl: null });
  for (const [one, other] of [["上海银行", "北京银行"], ["南京大学", "北京大学"], ["广州农商银行", "成都农商银行"], ["西安交通大学", "上海交通大学"]] as const) {
    assert.equal(findDuplicateJd(jd(one), [jd(other)]), null, `${one} / ${other}`);
  }
  for (const [one, other] of [["深圳青橙数科有限公司", "青橙数科"], ["深圳市青橙数科", "深圳青橙数科有限公司"], ["上海银行", "上海银行股份有限公司"]] as const) {
    assert.equal(findDuplicateJd(jd(one), [jd(other)])?.reason, "same_title_company", `${one} / ${other}`);
  }
  const asks = "任职要求：\n1、熟悉信贷\n2、本科以上\n3、有客户资源";
  assert.equal(findDuplicateJd(jd("上海银行", `上海银行\n${asks}`), [jd("北京银行", `北京银行\n${asks}`)]), null);
});

test("a posting names the employer only when it names that one", () => {
  assert.equal(namesCompany("上海银行诚聘客户经理", "北京银行"), false);
  assert.equal(namesCompany("公司近地铁，大学英语四级", "南京大学"), false);
  assert.equal(namesCompany("公司近地铁", "上海地铁"), false);
  assert.equal(namesCompany("上海银行诚聘客户经理", "上海银行股份有限公司"), true);
  assert.equal(namesCompany("青橙数科诚聘", "深圳青橙数科有限公司"), true);
  assert.equal(namesCompany("来自上海的青橙数科", "深圳青橙数科有限公司"), true);
});

// Read in the window the user types in, so a second here is a second without any answer.
test("a strange page is read at once", () => {
  const pages = [
    Array.from({ length: 5000 }, (_, index) => `关于甲乙${index}`).join("\n"),
    `1${" ".repeat(49_000)}x`, `公司${"\t".repeat(49_000)}x`, `任职要求：\n1、a${" \t".repeat(24_000)}b`,
  ];
  for (const page of pages) {
    const started = performance.now();
    readJdTextHints(page);
    splitRequirementLines(page);
    const took = performance.now() - started;
    assert.ok(took < 700, `${took.toFixed(0)} ms for ${JSON.stringify(page.slice(0, 12))}`);
  }
});

test("the site a posting was copied from is not the employer, and a role is not a place", () => {
  for (const [text, title] of [
    ["后端工程师\nBOSS直聘\n来自BOSS直聘\n职位要求：\n1、Go", "后端工程师"],
    ["数据分析师\n拉勾招聘\n拉勾招聘是互联网招聘平台\n任职要求\n1、SQL", "数据分析师"],
    ["Backend Engineer\nLinkedIn\nJoin LinkedIn to apply\nRequirements:\n- Go", "Backend Engineer"],
    ["Physician Assistant, PA\nNight shift\nRequirements:\n- License", "Physician Assistant, PA"],
    ["Sales Manager, IN\nRequirements:\n- CRM", "Sales Manager, IN"],
  ] as const) assert.deepEqual(readJdTextHints(text), { title });
  assert.equal(readJdTextHints("公司：BOSS直聘\n岗位：后端工程师").company, "BOSS直聘");
  assert.equal(readJdTextHints("Backend Engineer\nPittsburgh, PA\nRequirements:\n- Go").location, "Pittsburgh, PA");
});
