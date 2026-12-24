import assert from "node:assert/strict";
import test from "node:test";

import { evaluateClickTarget, type ClickTargetHint } from "../src/desktop/main/browser/browser-click-guards.js";
import { buildClickHintScript } from "../src/desktop/main/browser/browser-click-hint-script.js";
import { formStep } from "../src/desktop/main/browser/browser-form-page.js";
import { atLastStep } from "../src/desktop/main/browser/browser-next-step.js";
import { miniPage, type MiniNode } from "./support/mini-dom.js";

const hint = (text: string, change: Partial<ClickTargetHint> = {}): ClickTargetHint => ({
  tagName: "BUTTON", type: "button", typeAttribute: "button", role: null, ariaLabel: "", text, value: "", name: "", id: "",
  testId: "", title: "", href: "", className: "", download: false, inForm: false, ...change,
});
const allowed = (text: string, change: Partial<ClickTargetHint> = {}) => evaluateClickTarget(hint(text, change)).allow;
const el = (tag: string, attrs: Record<string, string> = {}, ...children: (MiniNode | string)[]): MiniNode => ({ tag, attrs, children });

test("no button that goes on is pressed for the user on the last step of a form", () => {
  for (const text of ["下一步", "保存并继续", "儲存並繼續", "继续", "Next", "Save and Continue", "Go to next step"]) {
    assert.equal(allowed(text, { steps: ["第 3 步，共 3 步"] }), false, text);
    assert.equal(allowed(text, { steps: ["第 2 步，共 3 步"] }), true, text);
  }
  for (const line of ["步骤 3/3", "步驟 3 / 3", "第三步，共三步", "Step 4 of 4: Questions", "4 of 4 steps", "heading: 最后一步：补充问题"]) {
    assert.equal(atLastStep({ steps: [line] }), true, line);
  }
  // The name of the last step in a list of steps, dates and grades are no last step.
  for (const line of ["最后一步", "步骤 1/3", "毕业时间 12/12，GPA 4/4", "Step 1 of 1", "Next month"]) {
    assert.equal(atLastStep({ steps: [line] }), false, line);
  }
  assert.equal(allowed("下一步（3/3）"), false);
  assert.equal(allowed("添加项目经历", { steps: ["step 3/3"] }), true);
  assert.equal(allowed("Next month", { steps: ["step 3/3"] }), true);
});

test("a button is the user's when the page says that pressing it agrees or sends", () => {
  const refused: [string, string][] = [
    ["下一步", "点击“下一步”即表示您已阅读并同意《隐私政策》"], ["下一步", "点击下一步后将直接投递您的简历"],
    ["继续", "继续即视为您授权我们查询您的学历信息"], ["Continue", "By continuing, you agree to our Terms of Use."],
    ["Save and Continue", "Clicking Save and Continue will submit your application."],
  ];
  for (const [text, beside] of refused) assert.equal(allowed(text, { beside }), false, beside);
  for (const [text, beside] of [
    ["下一步", "点击下一步填写教育经历，提交前可以随时返回修改"], ["下一步", "点击提交即表示您已阅读并同意《隐私政策》"],
    ["Next", "By submitting this application, you certify that your answers are true."],
  ] as const) assert.equal(allowed(text, { beside, steps: ["第 1 步，共 3 步"] }), true, beside);
  assert.equal(allowed("下一步", { question: "确认投递该职位？ 下一步" }), false);
});

test("agreeing is the user's, also where the button says no more than 同意", () => {
  assert.equal(allowed("同意", { beside: "window: 隐私政策与用户协议 我们会收集" }), false);
  assert.equal(allowed("同意", { beside: "请阅读并同意《候选人隐私声明》" }), false);
  assert.equal(allowed("Allow", { beside: "window: Terms of use We keep your data" }), false);
  assert.equal(allowed("接受", { beside: "是否接受轮班\n隐私政策" }), true, "an answer about the job");
});

test("the step of the page is read from its list of steps", () => {
  const page = (at: number) => miniPage(
    el("ul", { class: "step-list" }, ...["基本信息", "教育经历", "问答"].map((text, i) => el("li", i === at ? { class: "on" } : {}, text))),
    el("div", {}, el("button", { type: "button", "data-fill-id": "n" }, "下一步")),
  ).run<ClickTargetHint>(buildClickHintScript("n"));
  assert.equal(evaluateClickTarget(page(1)).allow, true);
  assert.equal(evaluateClickTarget(page(2)).allow, false);
});

test("the form guide hands the last step to the user instead of asking the chat to press it", () => {
  assert.equal(formStep([hint("下一步", { steps: ["第 1 步，共 3 步"] })]), "next");
  assert.equal(formStep([hint("下一步", { steps: ["第 3 步，共 3 步"] })]), "submit");
});
