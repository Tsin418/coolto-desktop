import assert from "node:assert/strict";
import test from "node:test";

import { findDuplicateJd } from "../src/jd/duplicates.js";
import { readJdTextHints, splitRequirementLines } from "../src/jd/requirement-lines.js";
import { MAX_POSTINGS, splitPostings } from "../src/jd/several-postings.js";

const pasted = (ending: string) => ["后端开发工程师", "广州 · 校招 · 全职", "岗位职责", "- 负责核心业务系统的服务端设计与开发；", "- 参与系统性能优化与稳定性建设。",
  "任职要求", "- 2027 届本科及以上学历；", "- 熟悉 Java 或 Go，了解 MySQL。", ending].join("\n");

test("the last day to apply is no requirement, so the page of a pasted job is known again", () => {
  assert.equal(splitRequirementLines(pasted("网申截止：2027年1月14日")).required.length, 4);
  const saved = { id: "a", title: "后端开发工程师", company: "长风物流", rawText: pasted("网申截止：2027年1月14日"), sourceUrl: null };
  const page = { title: "后端开发工程师", company: "长风物流", rawText: pasted("申请职位"), sourceUrl: "https://jobs.example/job/4" };
  assert.equal(findDuplicateJd(page, [saved])?.reason, "same_text");
});

const block = (company: string, title: string) => [`公司：${company}`, `岗位名称：${title}`, "岗位职责", `- 负责${company}的产品规划与落地；`,
  "任职要求", "- 本科及以上学历；", "- 有两年以上产品经验。", ""].join("\n");

test("jobs of one name at different companies are not taken for one", () => {
  const parts = splitPostings([block("星河科技", "产品经理"), block("云帆网络", "产品经理"), block("青山软件", "产品经理")].join("\n"));
  assert.deepEqual(parts.map(({ text }) => readJdTextHints(text).company), ["星河科技", "云帆网络", "青山软件"]);
  assert.deepEqual(splitPostings([block("星河科技", "产品经理"), block("星河科技", "产品经理")].join("\n")), []);
});

test("forty jobs pasted at once are all read", () => {
  const text = Array.from({ length: 40 }, (_, index) => block(`第${index}号科技`, index % 2 ? "产品经理" : "数据分析师")).join("\n");
  assert.ok(MAX_POSTINGS >= 100);
  assert.equal(splitPostings(text).length, 40);
});

test("a company beside the title is read when the posting speaks of it", () => {
  const text = ["Product Manager - Monzo", "London", "About the role", "Monzo is a bank that lives on your phone.", "Requirements", "- 3 years of product work"].join("\n");
  assert.deepEqual([readJdTextHints(text).title, readJdTextHints(text).company], ["Product Manager", "Monzo"]);
  const team = ["Product Manager - Payments", "London", "Requirements", "- 3 years of Payments work"].join("\n");
  assert.equal(readJdTextHints(team).company, undefined);
});

test("a team, a skill or a town beside the title is no company, however the posting speaks of it", () => {
  const read = (beside: string, said: string) =>
    readJdTextHints([`Backend Engineer - ${beside}`, said, "Requirements", "- 3 years of backend work", "- SQL"].join("\n")).company;
  for (const [beside, said] of [
    ["Python", "We build payments. Python is our main language."], ["Python", "Python is a must for this role."],
    ["Growth", "At Growth, we own activation."], ["Payments", "Join Payments and rebuild our checkout."],
    ["Growth Team", "Growth Team is a group of twelve."], ["Berlin", "Berlin is our headquarters."], ["Berlin", "Join us at Berlin or Munich."],
    ["Kubernetes", "Kubernetes runs all of our services."], ["Contract", "Contract is six months."], ["Remote", "Remote is fine."],
  ] as const) assert.equal(read(beside, said), undefined, `${beside}: ${said}`);
  for (const [beside, said] of [
    ["Monzo", "Monzo is a bank that lives on your phone."], ["Fernway", "Fernway was founded in 2015."],
    ["Fernway", "At Fernway, we help people move house."], ["Fernway", "Join Fernway and help people move house."],
  ] as const) assert.equal(read(beside, said), beside, `${beside}: ${said}`);
});

test("one role in two cities is two jobs, in one text and beside a saved one", () => {
  const at = (company: string, city: string) => block(company, "产品经理").replace("岗位职责", `工作地点：${city}\n岗位职责`);
  assert.equal(splitPostings([at("星河科技", "北京"), at("星河科技", "上海"), at("云帆网络", "深圳")].join("\n")).length, 3);
  assert.equal(splitPostings([at("星河科技", "北京"), at("星河科技有限公司", "北京")].join("\n")).length, 0);
  const saved = { id: "a", title: "产品经理", company: "星河科技", rawText: at("星河科技", "北京"), sourceUrl: null };
  const now = (city: string, more = "") => findDuplicateJd({ title: "产品经理", company: "星河科技", sourceUrl: null,
    rawText: at("星河科技", city).replace("- 有两年以上产品经验。", `- 有五年以上产品经验。${more}`) }, [saved]);
  assert.equal(now("上海"), null);
  assert.equal(now("北京")?.reason, "same_title_company");
});

test("only a last day with a day is left out of the requirements", () => {
  const { required } = splitRequirementLines(pasted("- 投递截止：请附作品集链接，需熟悉 Figma"));
  assert.ok(required.some((line) => line.includes("Figma")));
});
