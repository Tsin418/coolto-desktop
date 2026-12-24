import assert from "node:assert/strict";
import test from "node:test";

import { looksLikeResume } from "../src/files/resume-recognition.js";

const CHINESE = `张三
电话：138 0000 0000 | 邮箱：zhangsan@example.com
教 育 背 景
某某大学 计算机科学与技术 本科 2018.09 - 2022.06
■ 实习经历
某某科技 后端开发实习生 2021.06 - 2021.09
岗位职责：
- 负责订单服务的重构，接口耗时下降 35%
专业技能：Go、MySQL、Redis`;
const ENGLISH = `Alice Chen
alice@example.test | (415) 555-0100
WORK EXPERIENCE
Example Inc. - Software Engineer, 2021 - 2024
Built the billing service for 2M users.
EDUCATION
Example University, B.S. Computer Science
SKILLS
TypeScript, Go`;

test("a short file with contact data and resume headings is a resume", () => {
  for (const text of [CHINESE, ENGLISH,
    ENGLISH.replace("alice@example.test | (415) 555-0100", "+86 138-0000-0000"),
    CHINESE.replace("教 育 背 景", "教育背景 EDUCATION"),
    CHINESE.replace("■ 实习经历", "工作/实习经历"),
    "李四\nlisi@example.com\n个人信息\n求职意向：产品经理\n工作经验\n某公司 产品经理\n自我评价\n踏实",
  ]) assert.equal(looksLikeResume(text), true, text.slice(0, 60));
});

test("anything the host is not sure about is handled as long material", () => {
  const cases: Record<string, string> = {
    "no way to reach the person": CHINESE.split("\n").filter((line) => !line.includes("电话")).join("\n"),
    "a project report": "项目总结报告\n联系人：a@example.com\n一、背景\n本项目旨在提升转化率。\n二、结果\n转化率提升 12%",
    "a job posting": "后端开发工程师\n岗位职责\n1. 负责后端开发\n任职要求\n1. 本科及以上\n教育背景：计算机相关\n工作经验：3 年\n简历发送至 hr@example.com",
    "an English job posting": "Software Engineer\nAbout the role\nExperience\n5 years\nEducation\nBS\nRequirements\nGo\njobs@example.com",
    "one heading only": "a@example.com\n工作经历\n某公司，后端开发",
    "words inside sentences": "你好，我想问一下教育背景和工作经历应该怎么写？我的邮箱是 a@example.com，项目经历也不多。",
    "long material": `${CHINESE}\n${"我负责了很多工作。".repeat(1_500)}`,
    "nothing": "  ",
  };
  for (const [name, text] of Object.entries(cases)) assert.equal(looksLikeResume(text), false, name);
});
