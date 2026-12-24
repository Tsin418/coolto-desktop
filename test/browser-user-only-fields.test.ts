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

test("declarations, signatures and proofs of being a person are the user's", () => {
  for (const statement of [
    "我已阅读并同意《隐私政策》和《用户协议》", "我已阅读并同意", "同意个人信息处理规则", "本人承诺以上信息真实有效，如有虚假愿承担相应责任",
    "本人授权贵司进行背景调查", "I have read and agree to the Terms of Service and Privacy Policy",
    "I certify that the information provided is true and complete", "Do you consent to the processing of your personal data? I agree",
    "Do you agree to our Privacy Policy? Yes", "I'm not a robot", "向右拖动滑块完成验证",
  ]) assert.equal(isUserOnlyField(field({ statement })), true, statement);
  for (const caption of ["同意并继续", "I agree", "Accept & continue", "点击按钮进行验证"]) {
    assert.equal(isUserOnlyField(field({ caption })), true, caption);
  }
  for (const label of ["电子签名", "Electronic signature (type your full name)", "Signature"]) assert.equal(named(label), true, label);
});

test("ordinary choices and questions about these subjects stay answerable", () => {
  for (const statement of [
    "是否接受出差 是", "您是否有合法工作授权？ 我有工作授权", "是否同意调剂 同意", "熟悉隐私计算", "I am willing to relocate",
    "Are you legally authorized to work in Canada? Yes", "之前投递过本公司", "英语 熟练 阅读", "您从哪里了解到我们的隐私计算岗位 招聘网站",
  ]) assert.equal(isUserOnlyField(field({ statement })), false, statement);
  for (const caption of ["继续", "同意", "Accept all cookies", "添加经历", "验证邮箱格式说明"]) {
    assert.equal(isUserOnlyField(field({ caption })), false, caption);
  }
  for (const label of ["请介绍你参与的隐私政策改版项目", "数字签名算法经验"]) assert.equal(named(label), false, label);
});
