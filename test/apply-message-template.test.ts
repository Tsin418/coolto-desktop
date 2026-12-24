import assert from "node:assert/strict";
import { test } from "node:test";

import type { ExperienceSummary } from "../src/api/types.js";
import { applyFacts, type ApplyFactsInput } from "../src/apply/apply-facts.js";
import { applyTemplates } from "../src/apply/message-template.js";

const NOTHING = { email: null, mailSubject: null, attachmentName: null, deadline: null };

export function experience(id: string, value: Partial<ExperienceSummary> & { content?: string }): ExperienceSummary {
  const { content = "", ...rest } = value;
  return {
    id, category: "work", title: "经历", organization: null, role: null, location: null, startDate: null, endDate: null,
    tags: [], status: "active", currentRevisionId: "r", createdAt: "", updatedAt: "", entityVersion: 1, deletedAt: null,
    currentRevision: { id: "r", experienceId: id, content, source: "manual", revisionHash: null, factBankStatus: "", createdAt: "" },
    ...rest,
  };
}

function facts(over: Partial<ApplyFactsInput> = {}) {
  return applyFacts({
    jd: {
      title: "产品经理 · 星河科技", company: "星河科技", location: "上海", sourceUrl: "https://jobs.example.com/1",
      rawText: "负责增长产品", requirements: [{
        id: "1", text: "SQL", category: "", importance: "high", keywords: ["SQL", "增长", "Go"], weight: null,
        v2Importance: null, v2Category: null,
      }],
    },
    delivery: NOTHING, profile: { fullName: "林溪", phone: "13800000000", contactEmail: "lin@example.com" },
    experiences: [
      experience("old", { organization: "旧公司", role: "运营", startDate: "2019-01", endDate: "2020-01" }),
      experience("new", { organization: "远山科技", role: "产品经理", startDate: "2021-03", endDate: "present", content: "用 SQL 分析增长漏斗，参加 Google 比赛" }),
      experience("school", { category: "education", title: "复旦大学", organization: "统计学", role: "本科" }),
    ],
    ...over,
  });
}

test("a greeting without a model says only what is saved, in at most 100 characters", () => {
  const text = applyTemplates(facts()).words.chat.body;
  assert.equal(text, "您好，我是林溪，对星河科技的产品经理很感兴趣。目前在远山科技担任产品经理。岗位提到的 SQL、增长，我的经历里都有。期待和您进一步沟通，谢谢！");
  assert.ok(text.length <= 100);
  const long = facts({ profile: { fullName: "林".repeat(30) } });
  assert.ok(applyTemplates(long).words.chat.body.length <= 100);
});

test("a requirement written as a sentence still names the skills in it", () => {
  const text = applyTemplates(facts({
    jd: { title: "前端", company: "星河", location: null, sourceUrl: null, rawText: "熟悉 TypeScript 与 Vue",
      requirements: [{ id: "1", text: "熟悉TypeScript与Vue，了解 Rust", category: "", importance: "high", keywords: [], weight: null, v2Importance: null, v2Category: null }] },
    experiences: [experience("e", { organization: "云帆", role: "前端", endDate: "present", content: "用 typescript 与 Vue 重构页面" })],
  })).words.chat.body;
  assert.match(text, /岗位提到的 TypeScript、Vue，我的经历里都有。/u);
});

test("a job without a description is written to in the language of its name", () => {
  const recorded = (title: string, company: string) => applyTemplates(facts({
    jd: { title, company, location: null, sourceUrl: null, rawText: "", requirements: [] },
  })).words;
  assert.match(recorded("后端开发工程师", "星河科技").chat.body, /^您好，我是林溪，对星河科技的后端开发工程师很感兴趣/u);
  assert.equal(recorded("后端开发工程师", "星河科技").email.subject, "应聘后端开发工程师-林溪");
  assert.match(recorded("Backend Engineer", "Acme").chat.body, /^Hello/u);
});

test("with nothing saved the texts have no holes and make nothing up", () => {
  const empty = applyTemplates(facts({ profile: {}, experiences: [] }));
  assert.equal(empty.words.chat.body, "您好，我对星河科技的产品经理很感兴趣。期待和您进一步沟通，谢谢！");
  for (const { subject, body } of Object.values(empty.words)) assert.doesNotMatch(`${subject}${body}`, /undefined|null|\n{3}|，。/u);
  assert.equal(empty.words.email.subject, "应聘产品经理");
});

test("the subject and the file name follow the posting, and unknown facts are named", () => {
  const { words, attachmentName, missing } = applyTemplates(facts({
    delivery: { ...NOTHING, mailSubject: "姓名+学校+岗位", attachmentName: "姓名_专业_到岗时间" },
  }));
  assert.equal(words.email.subject, "林溪-复旦大学-产品经理");
  assert.equal(attachmentName, "林溪_统计学_[到岗时间]");
  assert.deepEqual(missing, ["到岗时间"]);
});

test("an English posting gets English texts", () => {
  const { words } = applyTemplates(facts({
    jd: { title: "Data Analyst", company: "Acme", location: null, sourceUrl: null, rawText: "Work with SQL and dashboards.", requirements: [] },
    profile: { fullName: "Lin Xi" },
  }));
  assert.match(words.email.body, /^Hello,\n\nMy name is Lin Xi and I would like to apply for the Data Analyst role at Acme\./u);
  assert.equal(words.email.subject, "Application for Data Analyst - Lin Xi");
});
