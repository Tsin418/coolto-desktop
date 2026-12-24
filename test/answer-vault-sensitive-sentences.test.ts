import assert from "node:assert/strict";
import test from "node:test";

import { refusedAnswerWords } from "../src/agent-task/answer-vault-rules.js";
import type { AnswerVaultCategory } from "../src/agent-task/answer-vault-types.js";
import { refusedProfileWords } from "../src/profile/profile-extras.js";

const refused = (category: AnswerVaultCategory, question: string, answer: string) =>
  refusedAnswerWords({ category, question, answer });

test("today's pay is refused under every question about pay, in digits and in words", () => {
  for (const [category, question, answer] of [
    ["other", "期望薪资是多少？", "目前 20K，期望 25K"], ["other", "薪资情况", "现在 20K × 14，希望 25K"],
    ["salary_range", "期望薪资", "现在两万，希望两万五"], ["salary_range", "期望薪资", "上一份两万五，期望三万"],
    ["other", "What is your desired salary?", "currently 20k, hoping for 25k"], ["other", "补充说明", "我现在每月拿 20K"],
  ] as const) assert.ok(refused(category, question, answer), `${question} ${answer}`);
});

test("a wish given as a raise says nothing about today's pay", () => {
  for (const answer of ["在目前基础上涨 20%-30%", "比现在高 20% 左右", "在上一份基础上涨 15～20％"]) {
    assert.equal(refused("salary_range", "期望薪资", answer), undefined, answer);
    assert.equal(refusedProfileWords(answer, true), undefined, answer);
  }
  assert.ok(refused("salary_range", "期望薪资", "目前 20K，希望涨 20%"));
});

test("personal facts are refused in an introduction as people really write them", () => {
  for (const answer of [
    "我出生于1998年3月，毕业于浙江大学", "本人生于 1998 年", "我是残疾人，做过三年客服", "我是一名残障人士。", "本人持有二级残疾证",
    "我是汉族，本科学历", "汉族，本科", "男，26岁，本科", "我叫小王，女，本科", "已结婚，有一个孩子", "我怀孕三个月", "护照 E12345678",
    "账号 test 密码 abc123", "I have a disability", "I'm Hispanic and a team player", "I am a veteran.", "I am married to a teacher", "I'm female engineer",
  ]) assert.ok(refused("self_introduction", "请做一个自我介绍", answer), answer);
});

test("work that only touches such a subject can be written about", () => {
  for (const answer of [
    "公司诞生于 1998 年，我很认同它的文化", "负责残疾证办理系统的开发", "我是残疾人就业服务平台的产品经理", "做过藏族文化保护项目",
    "分析男、女用户的留存差异", "我有残疾人服务经验", "帮助有两个孩子的家庭选课程", "把验证码 99.5% 的识别率写进了报告", "参与商用密码产品的测试",
    "I built a password reset flow", "I am a veteran support coordinator", "I am passionate about veteran support programs",
  ]) assert.equal(refused("self_introduction", "请做一个自我介绍", answer), undefined, answer);
  assert.equal(refused("other", "Tell us about a race condition you fixed", "I used a mutex"), undefined);
  assert.equal(refused("strengths", "谈谈你对密码技术的理解", "做过国密算法"), undefined);
  for (const item of ["商用密码应用安全性评估师", "少数民族语言：藏语"]) assert.equal(refusedProfileWords(item, false), undefined, item);
  for (const item of ["残疾证", "身份证", "少数民族"]) assert.ok(refusedProfileWords(item, false), item);
});

test("declarations, card numbers, earlier pay and a grouped ID number are never kept", () => {
  for (const [question, answer] of [
    ["本人承诺以上信息真实有效", "是"], ["I certify that the above is true and complete", "Yes"], ["是否同意背景调查授权书", "同意"],
    ["最近一份工作的月薪", "20K"], ["驾驶证号", "1234"], ["银行卡号", "6222"], ["补充说明", "1101 0119 9003 0785 15"],
  ] as const) assert.ok(refused("other", question, answer), question);
  for (const question of ["你如何保证数据的真实性？", "How do you confirm the data is accurate and complete?", "介绍一下你做过的银行卡项目"]) {
    assert.equal(refused("other", question, "我会先核对来源，再抽样检查"), undefined, question);
  }
  assert.equal(refused("other", "作品编号", "2023 1105 88，2024 0312 77"), undefined);
});
