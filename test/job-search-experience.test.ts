import assert from "node:assert/strict";
import test from "node:test";

import { requiredYears } from "../src/job-search/experience.js";

test("the years a posting asks for are read in both languages", () => {
  for (const [title, text, years] of [
    ["后端工程师", "任职要求\n1、3年以上Java开发经验", 3], ["后端工程师", "本科及以上，5-8年互联网后端经验；1年团队管理经验", 5],
    ["运营", "工作经验：三年以上", 3], ["Java开发（3-5年）", "", 3], ["运营专员", "经验不限，欢迎应届生", 0],
    ["Engineer", "5+ years of professional software development experience", 5], ["Analyst", "Experience: 2-4 years", 2],
    ["Analyst", "At least 1 year experience in banking.", 1],
    ["后端工程师", "公司成立20年，业务遍及全球", null], ["后端工程师", "有5年以上经验者优先", null], ["产品经理", "负责产品规划", null],
  ] as const) assert.equal(requiredYears(title, text), years, `${title} / ${text}`);
});

test("how long the company has been around is not asked of anybody", () => {
  for (const text of ["公司深耕行业10年，团队经验丰富", "我们有15年以上行业经验", "成立8年来积累了大量经验",
    "Our team has 12 years of experience in fintech"]) assert.equal(requiredYears("产品经理", text), null, text);
  for (const text of ["我们需要你有3年以上工作经验", "公司要求 3 年以上相关经验"]) assert.equal(requiredYears("产品经理", text), 3, text);
});
