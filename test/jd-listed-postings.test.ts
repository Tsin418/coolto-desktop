import assert from "node:assert/strict";
import test from "node:test";

import { readJdTextHints } from "../src/jd/requirement-lines.js";
import { splitPostings } from "../src/jd/several-postings.js";

const names = (text: string) => splitPostings(text).map(({ title }) => title);

test("a recruiting article that only lists openings becomes one job each, with what they share", () => {
  const parts = splitPostings(`青禾资本实习生招聘
招聘岗位：
一、行业研究实习生（上海，2人）
负责行业数据整理与报告撰写
二、数据分析实习生（远程，1人）
熟练使用Excel、Python
三、品牌运营实习生（杭州，1人）
投递邮箱：jobs@qinghe.example.com
邮件标题：姓名-学校-岗位`);
  assert.deepEqual(parts.map(({ title }) => title), ["行业研究实习生", "数据分析实习生", "品牌运营实习生"]);
  assert.match(parts[0]!.text, /负责行业数据整理[\s\S]*jobs@qinghe\.example\.com/u);
  assert.doesNotMatch(parts[0]!.text, /熟练使用Excel/u);
  assert.deepEqual(parts.map(({ text }) => readJdTextHints(text).company), ["青禾资本", "青禾资本", "青禾资本"]);
  assert.match(parts[2]!.text, /工作地点：杭州/u);
});

test("a chat group list, a line of names and a table are lists too", () => {
  const group = splitPostings(`【内推】热招实习
1. 产品运营实习生 上海 200-250/天
2. 内容运营实习生 北京 200/天
3. 商业分析实习生 深圳 220/天
感兴趣的私聊我`);
  assert.deepEqual(group.map(({ title }) => title), ["产品运营实习生", "内容运营实习生", "商业分析实习生"]);
  assert.equal(readJdTextHints(group[1]!.text).location, "北京");

  const line = splitPostings(`云帆科技2027届校园招聘正式启动
招聘岗位：产品经理、运营专员、前端开发工程师
工作城市：上海、杭州
网申链接：https://jobs.yunfan.example.com/campus`);
  assert.deepEqual(line.map(({ title }) => title), ["产品经理", "运营专员", "前端开发工程师"]);
  assert.equal(new Set(line.map(({ text }) => text)).size, 3, "two saved jobs never have one text");
  assert.equal(readJdTextHints(line[0]!.text).company, "云帆科技");

  const table = splitPostings("公司\t岗位\t地点\t薪资\n星河科技\t产品实习生\t上海\t200/天\n蓝鲸科技\t运营实习生\t远程\t150/天");
  assert.deepEqual(table.map(({ text }) => readJdTextHints(text).company), ["星河科技", "蓝鲸科技"]);
});

test("one posting is not taken apart for the roles its lines mention", () => {
  for (const text of [
    "产品实习生\n任职要求：\n1、协助产品经理\n2、对接运营专员\n3、熟悉数据分析",
    "岗位职责\n- 配合产品经理\n- 支持测试工程师\n任职要求\n- 本科",
    "招聘岗位：产品经理\n负责需求分析",
    "招聘岗位：产品经理、有团队协作精神",
    "我们的团队\n- 产品经理 3 人\n- 设计师 2 人\n任职要求\n- 熟悉 Figma",
  ]) assert.deepEqual(names(text), [], text);
});

test("a message of a chat group names its employer and its job", () => {
  const hints = readJdTextHints("[内推] 蓝鲸科技 招 后端开发工程师 base上海 3-5年 25-40k·15薪 有意者发简历到 zhang@lanjing.example.com");
  assert.deepEqual([hints.title, hints.company, hints.location], ["后端开发工程师", "蓝鲸科技", "上海"]);
  assert.equal(readJdTextHints("我们团队招产品经理，欢迎推荐").company, undefined);
});

test("an employer joined to the job name, as text read from a picture is, gets its own field", () => {
  const hints = readJdTextHints("蓝鲸科技产品运营实习生\n工作地点: 上海\n岗位职责:\n1、 整理用户反馈");
  assert.deepEqual([hints.company, hints.title], ["蓝鲸科技", "产品运营实习生"]);
  for (const title of ["金融科技产品经理", "投资银行分析师", "高级科技产品经理"]) {
    assert.equal(readJdTextHints(`${title}\n任职要求\n1、本科`).title, title);
  }
  const remote = splitPostings("招聘岗位：\n一、数据分析实习生（远程，1人）\n二、品牌运营实习生（杭州，1人）");
  assert.equal(readJdTextHints(remote[0]!.text).location, "远程");
});

test("colleagues, duties and a ladder of ranks are not openings", () => {
  for (const text of [
    "岗位：产品经理\n协作对象：\n- UI设计师\n- 前端工程师\n- 测试工程师",
    "招聘岗位：\n前端开发工程师\n岗位职责：\n1. 配合产品经理\n2. 配合设计师",
    "晋升路径：\n- 产品助理\n- 产品经理\n- 产品总监",
    "面试官：\n- HR经理\n- 技术总监",
    "招聘岗位：产品经理/项目经理",
  ]) assert.deepEqual(names(text), [], text);
});

test("each line of a list keeps its own employer and place", () => {
  const facts = (text: string) => splitPostings(text).map((part) => {
    const hints = readJdTextHints(part.text);
    return [part.title, hints.company, hints.location];
  });
  const expected = [["产品实习生", "蓝鲸科技", "上海"], ["运营实习生", "星河网络", "北京"]];
  for (const text of [
    "本周内推汇总\n1. 蓝鲸科技 产品实习生 上海\n2. 星河网络 运营实习生 北京",
    "本周招聘岗位\n- 产品实习生 - 蓝鲸科技（上海）\n- 运营实习生 - 星河网络（北京）",
    "招聘岗位：\n【蓝鲸科技】产品实习生 上海\n【星河网络】运营实习生 北京",
  ]) assert.deepEqual(facts(text), expected, text);
  assert.deepEqual(facts("蓝鲸科技招聘\n工作地点：深圳\n招聘岗位：\n1. 产品经理（上海）\n2. 运营专员"),
    [["产品经理", "蓝鲸科技", "上海"], ["运营专员", "蓝鲸科技", "深圳"]]);
  assert.deepEqual(names("Open roles:\n- Software Engineer\n- Data Analyst"), ["Software Engineer", "Data Analyst"]);
});
