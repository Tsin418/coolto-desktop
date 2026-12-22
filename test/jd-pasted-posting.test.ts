import assert from "node:assert/strict";
import test from "node:test";

import { findDuplicateJd } from "../src/jd/duplicates.js";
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
    ["我们在找产品总监，base上海，年薪80-120w", "", "上海"],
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
