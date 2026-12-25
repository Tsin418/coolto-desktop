import assert from "node:assert/strict";
import test from "node:test";

import { knownKeyOf } from "../src/browser/known-field-names.js";
import { planKnownWrites, type KnownFacts } from "../src/browser/known-field-values.js";
import type { FormElementSummary } from "../src/browser/types.js";

const facts: KnownFacts = {
  name: "欧阳晓然", phone: "138 0000 0000", email: "xiaoran@example.com", city: "上海",
  github: "https://github.com/xr-example", currentCompany: "示例科技", referralCode: "R-42",
  education: [
    { school: "示例大学", major: "计算机科学", degree: "硕士", start: "2023-09", end: "2026-06" },
    { school: "样例学院", major: "软件工程", degree: "本科", start: "2019-09", end: "2023-06" },
  ],
  work: [{ company: "甲公司", role: "实习生", start: "2025-06", end: "present" }],
  answers: [{ question: "你期望的工作地点", answer: "上海或杭州" }],
};

let next = 0;
const field = (label: string, more: Partial<FormElementSummary> = {}): FormElementSummary => ({
  fillId: `f${next += 1}`, elementType: "input", inputType: "text", label, placeholder: "", required: false, ...more,
});
const written = (fields: FormElementSummary[], from = facts) => {
  const values = new Map(planKnownWrites(fields, from).map((write) => [write.fillId, write.choices[0]]));
  return fields.map((item) => values.get(item.fillId));
};

test("columns whose name says one thing are filled from the user's material", () => {
  assert.deepEqual(written([
    field("姓名 *"), field("手机号码"), field("电子邮箱"), field("所在城市"), field("GitHub URL"), field("内推码（选填）"),
    field("当前公司"), field("请输入学校名称"), field("最高学历"), field("姓"), field("名"),
  ]), ["欧阳晓然", "138 0000 0000", "xiaoran@example.com", "上海", "https://github.com/xr-example", "R-42",
    "示例科技", "示例大学", "硕士", "欧阳", "晓然"]);
});

test("a name that can be read in two ways, and what is someone else's, stays empty", () => {
  for (const name of ["联系人姓名", "紧急联系人电话", "推荐人邮箱", "公司名称", "公司", "职位", "开始时间", "城市", "Location", "身份证号", "性别"]) {
    assert.deepEqual(written([field(name)]), [undefined], name);
  }
  assert.deepEqual(written([field("姓名", { section: "紧急联系人" }), field("手机", { section: "紧急联系人" })]), [undefined, undefined]);
  assert.deepEqual(written([field("邮箱"), field("邮箱")]), [undefined, undefined], "nobody can tell them apart");
  assert.deepEqual(written([field("First name")]), [undefined], "a Chinese name has no spelling to guess");
  assert.deepEqual(written([field("名字")]), [undefined], "alone it may ask for the whole name");
  assert.deepEqual(written([field("姓氏"), field("名字")]), ["欧阳", "晓然"]);
  // Two names for the same thing are not two questions of the same name.
  assert.deepEqual(written([field("邮箱"), field("个人邮箱")]), ["xiaoran@example.com", "xiaoran@example.com"]);
  assert.deepEqual(written([field("Email Required")]), ["xiaoran@example.com"]);
  assert.equal(knownKeyOf("Referrer email"), undefined);
});

test("what the page holds already is not written over", () => {
  assert.deepEqual(written([field("姓名", { currentValue: "张伟" }), field("邮箱", { currentValue: "请选择" })]),
    [undefined, "xiaoran@example.com"]);
});

test("blocks of education are filled in the order of the page and never mixed", () => {
  const block = (at: number, school = "") => [
    field("学校", { section: `教育经历 #${at}`, ...(school ? { currentValue: school } : {}) }),
    field("专业", { section: `教育经历 #${at}` }), field("结束时间", { section: `教育经历 #${at}` }),
  ];
  assert.deepEqual(written([...block(1), ...block(2)]), ["示例大学", "计算机科学", "2026-06", "样例学院", "软件工程", "2023-06"]);
  // The site filled the first block with the older school: it keeps that entry, the other block gets the rest.
  assert.deepEqual(written([...block(1, "样例学院"), ...block(2)]),
    [undefined, "软件工程", "2023-06", "示例大学", "计算机科学", "2026-06"]);
  assert.deepEqual(written(block(1, "别的大学")), [undefined, undefined, undefined], "a school the material lacks");
  assert.deepEqual(written([...block(1), ...block(2), ...block(3)]).slice(6), [undefined, undefined, undefined]);
});

test("work blocks take the company, and a date that is still running is left to the page", () => {
  const at = { section: "实习经历" };
  assert.deepEqual(written([field("公司名称", at), field("职位", at), field("开始时间", at), field("结束时间", at)]),
    ["甲公司", "实习生", "2025-06", undefined]);
  assert.deepEqual(written([field("公司名称", { section: "项目经历" })]), [undefined]);
});

test("a list takes only an entry that says the same", () => {
  const degree = (options: string[]) => written([field("学历", { elementType: "select", options })])[0];
  assert.equal(degree(["大专", "硕士研究生", "博士"]), "硕士研究生");
  assert.equal(degree(["大专", "本科", "博士"]), undefined);
  assert.deepEqual(written([field("Date Available", { inputType: "date" }), field("毕业时间", { inputType: "date", section: "教育经历" })]),
    [undefined, undefined], "a month is no day");
});

test("the country code goes into its own box, and the number beside it has none", () => {
  const code = (more: Partial<FormElementSummary> = {}) => field("区号", { elementType: "select", options: ["+31", "China +86"], ...more });
  assert.deepEqual(written([code(), field("手机号码")]), ["China +86", "138 0000 0000".replace(/ /gu, "")]);
  assert.deepEqual(written([code({ currentValue: "+31" }), field("手机号码")]), [undefined, "+86 13800000000"]);
  assert.deepEqual(written([field("手机号码", { currentValue: "+86" }), field("手机号码")]),
    [undefined, "13800000000"]);
});

test("a saved answer goes only where the very same question is asked", () => {
  assert.deepEqual(written([field("你期望的工作地点*"), field("你期望的工作城市")]), ["上海或杭州", undefined]);
  const choice = (label: string) => field(label, { inputType: "radio", text: "你期望的工作地点", checked: false });
  assert.deepEqual(written([choice("北京"), choice("上海或杭州")]), [undefined, "上海或杭州"]);
});
