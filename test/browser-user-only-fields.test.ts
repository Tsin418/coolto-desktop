import assert from "node:assert/strict";
import test from "node:test";

import { isUserOnlyField, type PageFieldDescriptor } from "../src/browser/user-only-field-policy.js";

// Date of birth, ID number, gender, ethnicity, disability and salary history are always the
// user's to fill in; the host refuses them no matter what the model asks for.
function field(patch: Partial<PageFieldDescriptor>): PageFieldDescriptor {
  return { names: [], group: "", autocomplete: "", choices: [], password: false, ...patch };
}
const named = (...names: string[]) => isUserOnlyField(field({ names }));

test("listed personal questions are recognised by their label", () => {
  for (const label of [
    "Date of birth", "Birth date", "Birthday", "Year of birth", "DOB", "出生日期", "出生年月", "生日",
    "ID number", "National ID", "Identity card number", "SSN", "Social Security Number",
    "Passport number", "Driver's license number", "身份证号", "证件号码", "护照号",
    "Gender", "Sex", "Preferred pronouns", "性别", "Race", "Ethnicity", "Race / Ethnicity",
    "Nationality", "民族", "国籍", "族裔", "Disability status", "Do you have a disability?",
    "是否残疾", "Veteran status",
    "Current salary", "Current annual base salary", "Previous compensation", "Last drawn salary",
    "Salary history", "Current CTC", "How much do you currently earn?",
    "当前薪资", "目前年薪", "现月薪", "上一份工作薪资", "过往薪资", "薪资流水", "ＳＳＮ",
    "短信验证码", "One-time code", "Password",
  ]) assert.equal(named(label), true, label);
});

test("a field with no label is recognised by its name, id or autocomplete", () => {
  for (const name of [
    "candidateGender", "date_of_birth", "dateOfBirth", "birthDate", "birth-year", "race_ethnicity",
    "currentSalary", "id_number", "nationalId", "disabilityStatus", "applicant.dob",
  ]) assert.equal(named("", name), true, name);
  for (const autocomplete of ["bday", "bday-year", "sex", "section-a one-time-code", "cc-number"]) {
    assert.equal(isUserOnlyField(field({ autocomplete })), true, autocomplete);
  }
  assert.equal(isUserOnlyField(field({ password: true })), true);
});

test("choices and group captions identify an unnamed question", () => {
  assert.equal(isUserOnlyField(field({ names: ["Asian"], group: "Race and ethnicity" })), true);
  assert.equal(isUserOnlyField(field({ names: ["日"], group: "出生日期" })), true);
  assert.equal(isUserOnlyField(field({ choices: ["请选择", "男", "女"] })), true);
  assert.equal(isUserOnlyField(field({ choices: ["Male", "Female", "Prefer not to say"] })), true);
  assert.equal(isUserOnlyField(field({ names: ["女"] })), true);
});

test("ordinary application fields stay writable", () => {
  for (const label of [
    "First name", "姓名", "Email", "手机号", "Expected salary", "Salary expectations",
    "What are your current salary expectations?", "期望薪资", "目前期望薪资", "Notice period",
    "Are you authorized to work in Canada?", "Languages", "How do you embrace change?",
    "12 Terrace Road", "traceId", "Essex office", "Disable email notifications", "Current company",
    "当前公司", "现居城市", "如何实现收入增长", "上一份工作职位", "Job ID number", "Identity and access management",
    "中央民族大学", "专业 宗教学", "Preferred location", "上传证件照", "Freeonline portfolio",
    "Criminal Justice Analyst experience", "Middle name", "Cover letter",
  ]) assert.equal(named(label), false, label);
  assert.equal(isUserOnlyField(field({ names: ["姓名"], group: "身份信息" })), false);
  assert.equal(isUserOnlyField(field({ names: ["Remote"], choices: ["Yes", "No"] })), false);
});
