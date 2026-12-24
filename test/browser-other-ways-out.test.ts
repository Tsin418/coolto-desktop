import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";

import { createsApplication, readSends, requestSends } from "../src/browser/acting-address.js";
import { isUserOnlyField } from "../src/browser/user-only-field-policy.js";
import { asksForSignature } from "../src/browser/user-only-statement.js";
import { evaluateClickTarget, isActionEntry, isSendCommand } from "../src/desktop/main/browser/browser-click-guards.js";
import type { ClickTargetHint } from "../src/desktop/main/browser/browser-click-target.js";
import { sendGuardOf } from "../src/desktop/main/browser/browser-send-guard.js";
import { assertNotUserOnlyField } from "../src/desktop/main/browser/browser-user-only-fields.js";
import { miniPage, type MiniNode } from "./support/mini-dom.js";

// A page has more ways to send than its form, and more ways to ask than a label.

const el = (tag: string, attrs: Record<string, string> = {}, ...children: (MiniNode | string)[]): MiniNode => ({ tag, attrs, children });
const button = (text: string, question: string, more: Partial<ClickTargetHint> = {}): ClickTargetHint => ({
  tagName: "BUTTON", type: "button", typeAttribute: "button", role: null, ariaLabel: "", text, value: "", name: "", id: "", testId: "",
  title: "", href: "", className: "", download: false, inForm: false, question, ...more,
});
const allows = (hint: ClickTargetHint) => evaluateClickTarget(hint, "https://hr.example").allow;
const HR = "https://hr.example";

test("a new tab, a script and a picture can hand in an application as well", async () => {
  const contents = Object.assign(new EventEmitter(), { executeJavaScript: async () => false });
  const guard = sendGuardOf(contents as never);
  assert.equal(guard.holdsBack(`${HR}/apply/submit?job=9`), false, "nothing was written yet");
  await guard.arm("write");
  assert.equal(guard.holdsBack(`${HR}/apply/submit?job=9`), true);
  assert.equal(guard.holdsBack(`${HR}/help`), false);
  assert.equal(await guard.takeStopped(), true);
  const judged = (method: string, path: string, resourceType: string, body = "") => guard.judges({ method, url: HR + path, resourceType,
    ...(body ? { uploadData: [{ bytes: Buffer.from(body) }] } : {}) } as never);
  assert.equal(judged("GET", "/toudi.php?id=9&callback=cb", "script"), true);
  assert.equal(judged("GET", "/static/js/submit.js", "script"), false);
  assert.equal(judged("GET", "/apply/submit?job=9", "image"), true);
  assert.equal(judged("GET", "/images/submit.png", "image"), false);
  assert.equal(judged("POST", "/graphql", "xhr", '{"operationName":"SubmitApplication"}'), true);
  assert.equal(judged("POST", "/graphql", "xhr", '{"operationName":"SaveApplicationDraft"}'), false);
  assert.equal(judged("POST", "/jobs/9/applications", "xhr", '{"city":"上海"}'), true);
  await guard.arm("click");
  assert.equal(judged("POST", "/jobs/9/applications", "xhr", '{"city":"上海"}'), false, "a pressed 'next' may open the form");
});

test("the last step of a form or a test counts as handing it in", () => {
  for (const path of ["/api/application/finalize", "/api/apply/confirm", "/survey/9/finish", "/exam/12/complete"]) assert.equal(requestSends("POST", HR + path), true, path);
  for (const path of ["/api/application/9/progress", "/api/file/part?confirm=1", "/api/applications/9/answers/save", "/api/profile/confirm-city"]) {
    assert.equal(requestSends("POST", HR + path), false, path);
  }
  assert.equal(readSends(`${HR}/apply/submit`), true);
  assert.equal(readSends(`${HR}/apply/submitted-list`), false);
  assert.equal(createsApplication("POST", `${HR}/jobs/9/applications`, '{"draft":true}'), false);
});

test("in a small window that asks whether to send, any way on is a yes", () => {
  const asked = "是否投递该职位？";
  for (const text of ["✅", "可以", "就这份", "用这份简历", "走起", "Yep", "Do it", "Let's go", "Looks good", "Y"]) assert.equal(allows(button(text, asked)), false, text);
  assert.equal(allows(button("", asked, { icon: "icon-check" })), false);
  assert.equal(allows(button("", asked, { icon: "icon-close" })), true);
  for (const text of ["取消", "稍后再说", "更换简历", "预览简历", "Cancel"]) assert.equal(allows(button(text, asked)), true, text);
  assert.equal(allows(button("可以", "")), true, "an answer on the page is none");
});

test("a drawn list named after an application still opens", () => {
  const list = { tagName: "DIV", type: null, typeAttribute: null, role: "combobox", opensList: true } as Partial<ClickTargetHint>;
  for (const name of ["应聘渠道", "申请职位类别", "投递来源"]) assert.equal(allows(button("请选择", "", { ...list, ariaLabel: name })), true, name);
  assert.equal(allows(button("立即投递", "", { ...list })), false);
});

test("consent and proofs of being a person are not typed for the user", () => {
  for (const name of ["请输入“我同意”以确认您已阅读《诚信承诺书》", "Type \"I agree\" to confirm that you accept the terms", "请输入您的姓名以确认以上信息属实",
    "3 + 5 = ?", "请输入图中字符", "Type the characters you see in the picture"]) assert.equal(asksForSignature(name), true, name);
  for (const name of ["姓名", "计算机等级", "图片作品链接", "字符编码经验", "同意调剂的城市", "2019-2023 年项目"]) assert.equal(asksForSignature(name), false, name);
});

test("a field that only its code names is still known", () => {
  const named = (name: string) => isUserOnlyField({ names: ["请填写", name], group: "", autocomplete: "", choices: [], password: false });
  for (const name of ["sfzh", "idCardNo", "certNo", "bankCard", "yhkh", "csrq", "minzu", "hyzk", "zzmm", "xingbie"]) assert.equal(named(name), true, name);
  for (const name of ["certName", "bankProject", "cityName", "field3", "zjxm", "idea"]) assert.equal(named(name), false, name);
});

test("'please say' belongs to the question before it", async () => {
  const check = (question: string, ...answers: string[]) => assertNotUserOnlyField({ executeJavaScript: async (script: string) => miniPage(
    el("div", {}, el("div", {}, question), el("div", {}, ...answers.map((text) => el("label", {}, el("input", { type: "radio", name: "g" }), text)),
      el("input", { "data-fill-id": "f", placeholder: "请注明" })))).run(script) } as never, "f");
  await assert.rejects(check("性别", "男", "女", "其他"), /sensitive_field/u);
  await check("了解渠道", "官网", "其他");
});

test("ways to answer are no commands", () => {
  assert.equal(isActionEntry("宣讲会"), false);
  assert.equal(isSendCommand("招聘网站"), false);
});
