import assert from "node:assert/strict";
import test from "node:test";

import type { ClickTargetHint } from "../src/desktop/main/browser/browser-click-guards.js";
import {
  formStep, isAnotherPage, looksLikeApplicationForm, saysSent, type FormPageFacts,
} from "../src/desktop/main/browser/browser-form-page.js";

function button(text: string, more: Partial<ClickTargetHint> = {}): ClickTargetHint {
  return {
    tagName: "BUTTON", type: "button", typeAttribute: "button", role: null, ariaLabel: "", text, value: "", name: "",
    id: "", testId: "", title: "", href: "", className: "", download: false, inForm: true, ...more,
  } as ClickTargetHint;
}
function page(url: string, title: string, fields: string[], more: Partial<FormPageFacts> = {}): FormPageFacts {
  return { url, title, buttons: [], lines: [], hasPassword: false,
    fields: fields.map((name) => ({ name, type: name.startsWith("file:") ? "file" : "text" })), ...more };
}

test("application forms are told from the other forms of the web", () => {
  const forms = [
    page("https://boards.example/acme/jobs/1", "Engineer", ["first name", "last name", "email", "file:resume/cv"]),
    page("https://hr.example/campus/apply", "校园招聘", ["姓名", "手机号码", "电子邮箱"]),
    page("https://hr.example/campus/apply?step=2", "校园招聘", ["毕业院校", "专业", "学历"]),
    page("https://x.example/a", "上传简历", ["file:简历附件", "姓名"]),
  ];
  for (const form of forms) assert.equal(looksLikeApplicationForm(form), true, form.url);
  const others = [
    page("https://shop.example/checkout", "Checkout", ["full name", "email", "phone"]),
    page("https://jobs.example/search", "Jobs", ["keyword", "city"]),
    page("https://jobs.example/login", "Sign in to apply", ["email", "phone"], { hasPassword: true }),
    page("https://jobs.example/jobs/1", "Engineer job", ["email"]),
  ];
  for (const other of others) assert.equal(looksLikeApplicationForm(other), false, other.url);
});

test("the next step is pressed for the user only when it cannot send the form", () => {
  const steps = ["第 1 步，共 3 步"];
  assert.equal(formStep([button("上一步"), button("下一步", { steps })]), "next");
  assert.equal(formStep([button("Save and continue →", { steps })]), "next");
  assert.equal(formStep([button("下一步", { steps, type: "submit", typeAttribute: "submit" })]), "next_by_hand");
  assert.equal(formStep([button("上一步"), button("下一步")]), "maybe_last", "the page does not say that a step follows");
  assert.equal(formStep([button("下一步", { type: "submit", typeAttribute: "submit" })]), "maybe_last");
  assert.equal(formStep([button("Submit application", { type: "submit", typeAttribute: "submit" })]), "submit");
  assert.equal(formStep([button("提交申请")]), "submit");
  assert.equal(formStep([{ ...button("下一步", { steps }), disabled: true }, button("保存草稿")]), "next_by_hand", "shown, but waiting for an answer");
  assert.equal(formStep([button("添加经历")]), "none");
  assert.equal(formStep([button("继续浏览其他岗位")]), "none");
});

test("a page is believed to say that the application arrived only when it says so", () => {
  for (const line of ["投递成功", "您的简历已投递", "当前申请已提交", "我们已收到你的申请，若合适会联系你",
    "Your application has been submitted. We will reply after we have read it.", "Thank you for applying!"]) {
    assert.equal(saysSent([line]), true, line);
  }
  for (const line of ["确认提交", "提交申请", "投递成功率 80%", "投递成功后可在个人中心查看", "如果申请已提交，请勿重复操作",
    "Once we have received your application, we will contact you", "Submit application"]) {
    assert.equal(saysSent([line]), false, line);
  }
});

test("a new question on the same page is not another page", () => {
  const before = ["姓名", "手机", "邮箱"];
  assert.equal(isAnotherPage(before, page("https://a.example", "", [...before, "微信"])), false);
  assert.equal(isAnotherPage(before, page("https://a.example", "", ["学校", "专业"])), true);
  assert.equal(isAnotherPage(before, page("https://a.example", "", [])), false);
});
