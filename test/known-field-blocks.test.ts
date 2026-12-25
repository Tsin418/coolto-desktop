import assert from "node:assert/strict";
import test from "node:test";

import { planKnownWrites, type KnownFacts } from "../src/browser/known-field-values.js";
import type { FormElementSummary } from "../src/browser/types.js";

const facts: KnownFacts = {
  name: "林晓然", phone: "13800000000", email: "xiaoran@example.com", city: "上海", website: "https://xiaoran.example.com",
  education: [
    { school: "示例大学", major: "计算机", degree: "硕士", start: "2021-09", end: "2024-06" },
    { school: "样例学院", major: "软件工程", degree: "本科", start: "2017-09", end: "2021-06" },
  ],
  work: [
    { company: "甲公司", role: "工程师", start: "2024-07", end: "present" },
    { company: "乙公司", role: "开发实习生", start: "2023-06", end: "2023-09" },
  ],
  answers: [],
};
const english: KnownFacts = { ...facts, name: "Xiaoran Lin", education: facts.education.map((entry, at) => ({ ...entry, degree: ["Master's Degree", "Bachelor's Degree"][at]! })) };

let next = 0;
/** "title: name, name" for each block; a value the page holds follows after "=". */
const form = (...blocks: string[]): FormElementSummary[] => blocks.flatMap((block) => {
  const [title = "", names = ""] = block.split(/:\s?/u);
  return names.split(", ").map((name) => {
    const [label = "", currentValue = ""] = name.split("=");
    return { fillId: `f${next += 1}`, elementType: "input" as const, inputType: "text", label, placeholder: "", required: false, currentValue, ...(title ? { section: title } : {}) };
  });
});
const written = (from: KnownFacts, ...blocks: string[]): string => {
  const fields = form(...blocks);
  const values = new Map(planKnownWrites(fields, from).map((write) => [write.fillId, write.choices[0]]));
  return fields.map((field) => values.get(field.fillId) ?? "-").join(" ");
};
const MINE = "林晓然 13800000000 xiaoran@example.com";

test("another person's block stays empty, whatever its title says", () => {
  for (const title of ["紧急联络人", "担保人信息", "见证人", "法定代表人", "随行人员", "队员一", "指导老师", "直属上级", "子女", "Next of kin", "Current manager",
    "Hiring team contact", "Referral", "Refer a friend", "Additional applicant", "Dependents", "Landlord", "Who should we call?", "Agency", "Notfallkontakt"]) {
    assert.equal(written(facts, "基本信息: 姓名, 手机, 邮箱", `${title}: 姓名, 所在城市, 学校`), `${MINE} - - -`, title);
    assert.equal(written(facts, `${title}: 手机`), "-", `${title} alone`);
  }
  assert.equal(written(facts, "随行人员: 姓名, 手机"), "- -");
  assert.equal(written(facts, "Dependents: 姓名, 手机"), "- -");
});

test("the applicant's own block is found by its title, or as the first one that asks for a person", () => {
  for (const title of ["基本信息", "个人资料", "申请人", "一、个人信息（必填）", "Your details", "My Information", "Apply for this job * indicates a required field",
    "SUBMIT YOUR APPLICATION", "JOB AD Share page", "高级前端工程师", "Persönliche Daten", ""]) {
    assert.equal(written(facts, `${title}: 姓名, 手机, 邮箱`, "紧急联系人: 姓名, 手机"), `${MINE} - -`, title);
  }
  // A block that is titled like its only field, and the other parts of one form.
  assert.equal(written(facts, "姓名: 姓名", "手机: 手机", "联系方式: 邮箱", "Links: 个人网站"), `${MINE} https://xiaoran.example.com`);
  // The box of a newsletter does not make the mail address of the form unclear.
  assert.equal(written(facts, "填写简历: 姓名, 手机, 邮箱", ": 邮箱"), `${MINE} -`);
  // The name is asked already, so the next block with a phone is not the applicant's.
  assert.equal(written(facts, ": 姓名", "Interpreter: 手机, 邮箱"), "林晓然 - -");
  // A block that asks how somebody is related to the applicant is about that somebody.
  assert.equal(written(facts, "可以联系谁: 姓名, 与本人关系, 手机"), "- - -");
});

test("names of things in a list are not the user's name", () => {
  assert.equal(written(english, "Certifications: Name, Website"), "- -");
  assert.equal(written(facts, "资格证书: 姓名", "社团活动: 学校", "Projects: Website, Start date"), "- - - -");
});

test("a second person without a title of their own is left alone from there on", () => {
  assert.equal(written(facts, ": 姓名, 手机, 姓名, 邮箱, 所在城市"), "- 13800000000 - - -");
});

test("the contact columns of an employer or a school are not the user's", () => {
  assert.equal(written(facts, "工作经历: 公司名称, 职位, 电话, 所在城市, 个人网站, 姓名", "教育经历: 学校, 所在城市, 电子邮件"), "甲公司 工程师 - - - - 示例大学 - -");
});

test("a wish, a permit and the work for this very company are not the work history", () => {
  for (const title of ["期望工作", "工作意向", "Work preferences", "Work authorization", "Previous employment with Sample Corp", "Military experience",
    "Employment you are applying for", "Hours available for work", "Job details"]) {
    assert.equal(written(facts, `${title}: 公司, 职位, 开始时间`), "- - -", title);
    // And they take no entry away from the history that follows.
    assert.equal(written(facts, `${title}: 开始时间, 结束时间`, "工作经历: 公司, 职位"), "- - 甲公司 工程师", title);
  }
});

test("internships and jobs do not change places, and neither do the stages of an education", () => {
  assert.equal(written(facts, "实习经历: 公司, 职位", "工作经历: 公司, 职位"), "乙公司 开发实习生 甲公司 工程师");
  assert.equal(written(facts, "Current Employment: 公司"), "甲公司");
  assert.equal(written(facts, "高中教育: 学校, 开始时间", "本科教育: 学校, 专业", "研究生教育: 学校"), "- - 样例学院 软件工程 示例大学");
  assert.equal(written(facts, "High School Education: 学校", "Undergraduate education: 学校", "博士教育: 学校"), "- 样例学院 -");
  assert.equal(written(facts, "教育经历（请从高中开始填写） #1: 学校, 专业"), "- -");
  // One column with the highest degree is no entry of the history.
  assert.equal(written(facts, "最高学历: 最高学历", "教育经历: 学校, 专业"), "硕士 示例大学 计算机");
});

test("two posts at one company are not told apart by its name", () => {
  const twice = { ...facts, work: [{ company: "甲公司", role: "高级工程师", start: "2024-07" }, { company: "甲公司", role: "工程师", start: "2022-07" }] };
  assert.equal(written(twice, "工作经历 #1: 公司=甲公司, 职位", "工作经历 #2: 公司=甲公司, 职位"), "- - - -");
  assert.equal(written(twice, "工作经历 #1: 公司, 职位", "工作经历 #2: 公司, 职位"), "甲公司 高级工程师 甲公司 工程师");
});

test("the highest degree is not guessed from words this list does not know", () => {
  const of = (degree: string): KnownFacts => ({ ...facts, education: [{ school: "新大学", degree }, { school: "旧大学", degree: "Bachelor's Degree" }] });
  assert.equal(written(of("MSc Computer Science"), ": 学校, 最高学历"), "新大学 MSc Computer Science");
  assert.equal(written(of("MBA"), ": 学校"), "新大学");
  assert.equal(written(of("Lizentiat"), ": 学校, 最高学历"), "- -");
  assert.equal(written({ ...facts, education: [{ school: "新大学", degree: "Lizentiat" }] }, ": 学校"), "新大学");
});

test("what the label or a hint says about somebody else wins over the plain name", () => {
  const one = (more: Partial<FormElementSummary>) => planKnownWrites([{ ...form(": 姓名")[0]!, ...more }], facts).map(({ choices }) => choices[0]);
  assert.deepEqual(one({}), ["林晓然"]);
  assert.deepEqual(one({ placeholder: "请输入推荐人姓名" }), []);
  assert.deepEqual(one({ label: "推荐人", placeholder: "姓名" }), []);
  assert.deepEqual(one({ label: "Previous employer", placeholder: "Name" }), []);
  assert.deepEqual(one({ label: "", placeholder: "姓名" }), ["林晓然"]);
  assert.deepEqual(one({ hint: "Name of the person who referred you" }), []);
  assert.deepEqual(one({ hint: "Your recruiter will use this name" }), ["林晓然"]);
});

test("numbered questions and other plain ways to ask are understood", () => {
  assert.equal(written(facts, ": 1. 姓名, 2、手机号, Q3. 邮箱"), MINE);
  assert.equal(written(facts, ": 真实姓名, 本人手机号, Your email"), MINE);
  assert.equal(written(facts, ": 姓名 Name, 手机/Mobile, 邮箱（E-mail）, 推荐人姓名 Referrer Name"), `${MINE} -`);
  assert.equal(written(facts, "教育经历+ 添加: 学校"), "示例大学");
  assert.equal(written(facts, ": 姓名（请把身份证号写在这里）, 手机, 请把手机号和邮箱都发到 a@example.org"), "- 13800000000 -");
  assert.equal(written(facts, "学习经历: 起始年月, 终止年月, 学历, 学位", "工作经历: 单位名称, 职务"), "- - - - 甲公司 工程师");
  assert.equal(written(facts, "学习经历 #1: 学校, 起始年月, 学历, 学位", "学习经历 #2: 学校, 终止年月, 学历, 学位"), "示例大学 2021-09 硕士 硕士 样例学院 2021-06 本科 学士");
  assert.equal(written(facts, ": 2. 内推人姓名, 父亲姓名, 学生家长手机"), "- - -");
  assert.equal(written(english, ": Applicant first name, Given name(s), Your manager"), "Xiaoran Xiaoran -");
});

test("an address the page holds already is confirmed only when it is the user's own", () => {
  assert.equal(written(facts, ": 邮箱=other@example.com, Confirm email"), "- -");
  assert.equal(written(facts, ": 邮箱=xiaoran@example.com, Confirm email"), "- xiaoran@example.com");
});

test("a number is not taken for a Chinese one, and not put behind another country's code", () => {
  const code = (options: string[], currentValue = ""): FormElementSummary => ({ ...form(`: 区号=${currentValue}`)[0]!, elementType: "select", options });
  const plan = (phone: string, box: FormElementSummary) => planKnownWrites([box, ...form(": 手机")], { ...facts, phone }).map(({ choices }) => choices[0]);
  assert.deepEqual(plan("1 (415) 555-0100", code(["+1", "+86"])), ["1 (415) 555-0100"]);
  assert.deepEqual(plan("07700 900123", code(["+1", "+44"], "+1")), []);
  assert.deepEqual(plan("+44 7700 900123", code(["+1", "+44"], "+1")), ["+44 7700 900123"]);
  assert.deepEqual(plan("13800000000", code(["+1", "+86"])), ["+86", "13800000000"]);
  // Many sites draw the country beside the number as a button, whose name says which one is chosen.
  const drawn = (label: string, currentValue: string): FormElementSummary => ({ ...form(": x")[0]!, elementType: "button", inputType: "", label, text: currentValue, currentValue });
  for (const [label, held] of [["Change country, selected Sweden (+46)", "Sweden"], ["Change country for phone number, currently selected Hong Kong (+852)", "+852"],
    ["Select country calling code: Netherlands", "Netherlands"], ["", "+49"]]) {
    assert.deepEqual(plan("13800000000", drawn(label!, held!)), ["+86 13800000000"], held);
    assert.deepEqual(plan("07700 900123", drawn(label!, held!)), [], held);
  }
  // A button has words and no value, and may stand in no block while the number does.
  const flag = { ...drawn("Selected Sweden (+46)", ""), text: "SE" };
  const inBlock = [flag, ...form("Your details: 手机")];
  assert.deepEqual(planKnownWrites(inBlock, facts).map(({ choices }) => choices[0]), ["+86 13800000000"]);
  // The number's own box may start with the code of the country the button shows.
  assert.deepEqual(planKnownWrites([drawn("Select country calling code: Netherlands", "Netherlands"), ...form(": 手机=+31")], facts).map(({ choices }) => choices[0]), ["+86 13800000000"]);
  // The entries a list offers are not what is chosen in it.
  assert.deepEqual(plan("13800000000", { ...code(["+1", "+86"]), text: "+1 +86" }), ["+86", "13800000000"]);
  assert.deepEqual(plan("13800000000", drawn("Select country calling code: China", "China")), ["13800000000"]);
  assert.deepEqual(plan("13800000000", drawn("Change country, selected China (+86)", "China")), ["13800000000"]);
  assert.deepEqual(plan("07700 900123", drawn("Country", "United Kingdom")), ["07700 900123"], "where somebody lives is no code");
  assert.deepEqual(plan("13800000000", drawn("Add a phone number", "Add a phone number")), ["13800000000"]);
  // An empty box for an area code belongs to a landline, or to a number that is written in parts.
  assert.equal(written(facts, ": 区号, 联系电话"), "- -");
  assert.equal(written(facts, ": 区号, 手机号"), "- 13800000000");
  assert.equal(written(facts, ": Area Code, Phone Number"), "- -");
});
