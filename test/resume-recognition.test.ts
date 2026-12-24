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

// Each of these was taken for long material: many steps, no profile, and the file was not kept.
test("a resume is recognized however its headings and its phone number are set", () => {
  const contact = "张三\n13800000000 zhangsan@example.com";
  const cases: Record<string, string> = {
    "headings beside the text": `${contact}\n教育背景 2018.09-2022.06 某某大学 计算机 本科\n实习经历    2021.06-2021.09    某某科技\n专业技能\tGo MySQL`,
    "numbered headings": `${contact}\n一、教育背景\n某某大学\n（二）工作经历\n某公司\n3、技能\nGo`,
    "headings with a remark": `${contact}\n工作经历（3 年）\n某公司\n教育经历（本科）\n某某大学`,
    "longer names": `${contact}\n主要工作经历\n某公司\n教育与培训\n某某大学`,
    "a landline": "张三\n电话：010-62345678\n教育背景\n某某大学\n工作经历\n某公司",
    "a phone number in groups": "张三\n138 000 00000\n教育背景\n某某大学\n工作经历\n某公司",
    "full-width characters": "张三\n电话：１３８００００００００\n【教育背景】\n某某大学\n【工作经历】\n某公司",
    "English beside the text": "Bob\nbob@example.com\nEDUCATION   Example University, 2018 - 2022\nWORK EXPERIENCE Example Inc.\nSKILLS Go",
    "roman numbers": "Bob\nbob@example.com\nI. Education\nExample University\nII. Work & Leadership Experience\nExample Inc.",
    "names in two languages": `${contact}\n教育背景 | EDUCATION\n某某大学\n工作经历 / EXPERIENCE\n某公司`,
    "text after a colon": `${contact}\n教育背景：2018.09-2022.06 某某大学\n工作经历：\n某公司`,
    "months before the year": "Bob\nbob@example.com\nWork Experience\nExample Inc. 03/2019 - 05/2021\nResponsibilities: billing, 5+ years\nEducation\nExample University",
    "duties inside a job": `${contact}\n工作经历\n某公司 2021.03 - 至今\n工作职责：负责招聘系统\n教育经历\n某某大学`,
  };
  for (const [name, text] of Object.entries(cases)) assert.equal(looksLikeResume(text), true, name);
});

// A saved posting names the same sections and an address; it was taken for the user's resume.
test("a posting, a form or a letter with an address is no resume", () => {
  const cases: Record<string, string> = {
    "a short posting": "招聘后端开发\n工作职责\n负责订单服务\n学历：本科\n工作经验：3-5年\n联系方式：hr@example.com",
    "an English posting": "Backend Engineer\nExperience\n3+ years in Go\nEducation\nBachelor\nSkills\nGo\nContact hr@example.com",
    "an empty form": "应聘登记表\n基本信息\n姓名：\n教育经历\n工作经历\n联系电话：13800000000",
    "a letter": "推荐信\n尊敬的老师：\n教育背景：某某大学\n联系方式：13800000000",
    "a posting in short lines": "后端开发\n职位要求：本科\n工作经验\n3 年\n技能\nGo\nhr@example.com",
    "a transcript": "成绩单\n学历：本科\n联系方式：010-62345678",
  };
  for (const [name, text] of Object.entries(cases)) assert.equal(looksLikeResume(text), false, name);
});
