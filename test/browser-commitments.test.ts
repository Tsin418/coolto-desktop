import assert from "node:assert/strict";
import test from "node:test";

import { bodySends } from "../src/browser/request-body.js";
import { personalFactIn } from "../src/browser/stated-facts.js";
import { isUserOnlyField } from "../src/browser/user-only-field-policy.js";
import { evaluateClickTarget, isActionEntry } from "../src/desktop/main/browser/browser-click-guards.js";
import type { ClickTargetHint } from "../src/desktop/main/browser/browser-click-target.js";
import { assertNotUserOnlyField } from "../src/desktop/main/browser/browser-user-only-fields.js";
import { miniPage, type MiniNode } from "./support/mini-dom.js";

const button = (text: string, more: Partial<ClickTargetHint> = {}): ClickTargetHint => ({
  tagName: "BUTTON", type: "button", typeAttribute: "button", role: null, ariaLabel: "", text, value: "", name: "", id: "", testId: "",
  title: "", href: "", className: "", download: false, inForm: false, ...more,
});
const allows = (text: string, more?: Partial<ClickTargetHint>) => evaluateClickTarget(button(text, more), "https://hr.example").allow;
const field = (more: object) => isUserOnlyField({ names: [], group: "", autocomplete: "", choices: [], password: false, ...more });
const el = (tag: string, attrs: Record<string, string> = {}, ...children: (MiniNode | string)[]): MiniNode => ({ tag, attrs, children });

test("paying, answering an offer, giving access and showing the resume to others are the user's", () => {
  for (const text of ["立即支付", "去付款", "开通会员", "Pay now", "Subscribe", "接受 Offer", "拒绝 Offer", "确认参加面试", "确认到场", "婉拒", "Accept offer", "Decline interview",
    "授权", "Authorize", "Allow access", "公开简历", "推荐给猎头", "一键群发", "极速求职", "想要联系"]) {
    assert.equal(allows(text), false, text);
  }
  for (const text of ["支付方式", "接受", "拒绝", "接受调剂", "收藏", "同步最新简历信息", "面试安排", "Subscribe settings"]) assert.equal(allows(text), true, text);
  assert.equal(allows("向所有企业公开我的简历", { tagName: "INPUT", type: "checkbox", typeAttribute: "checkbox", role: "switch" }), false);
});

test("a window that lets the user choose the resume to send is confirmed by the user", () => {
  for (const question of ["选择要投递的简历 林知夏.pdf 确定 取消", "投递确认 将使用「产品经理」这份简历 好的 取消"]) assert.equal(allows("确定", { question }), false, question);
  assert.equal(allows("确定", { question: "请选择应聘渠道 官网 内推 确定 取消" }), true);
});

test("a button that says nothing is judged by its code, its id and its icon", () => {
  assert.equal(allows("确定", { code: "submitApply(9)" }), false);
  assert.equal(allows("确定", { code: "this.form.submit()" }), false);
  assert.equal(allows("确定", { id: "btnTijiao" }), false);
  assert.equal(allows("", { icon: "iconfont icon-goutong" }), false);
  for (const [text, code] of [["筛选", "applyFilter(3)"], ["搜索", "this.form.submit()"], ["保存", "saveAndCheckApply()"]] as const) assert.equal(allows(text, { code }), true, text);
});

test("ways to be interviewed are answers, and none of them starts a chat", () => {
  for (const text of ["在线沟通", "电话沟通", "现场面试"]) assert.equal(isActionEntry(text), false, text);
  assert.equal(isActionEntry("立即沟通"), true);
});

test("the body of a request tells what its address does not", () => {
  for (const body of ['{"operationName":"SubmitApplication"}', '{"query":"mutation applyToJob($id: ID!) { x }"}', '{"status":"SUBMITTED"}', "m=toudi&job=9",
    'x\r\nContent-Disposition: form-data; name="action"\r\n\r\nsubmit\r\n--x', '{"isSubmit":true}']) {
    assert.equal(bodySends(body), true, body);
  }
  for (const body of ['{"operationName":"SaveApplicationDraft"}', '{"q":1,"a":"上海"}', '{"status":"DRAFT"}', "city=上海", '{"operationName":"applyFilters"}', '{"isSubmit":false}', ""]) {
    assert.equal(bodySends(body), false, body);
  }
});

test("answers, columns and blocks tell a personal question that is not written", () => {
  for (const choices of [["汉族", "回族"], ["未婚", "已婚"], ["中共党员", "共青团员", "群众"], ["先生", "女士"], ["Mr.", "Ms."], ["18-24岁", "25-30岁"]]) {
    assert.equal(field({ choices: ["请选择", ...choices] }), true, choices.join());
  }
  for (const choices of [["男装", "女装"], ["有", "无"], ["应届生", "社会人士"], ["1-3年", "3-5年"]]) assert.equal(field({ choices }), false, choices.join());
  assert.equal(field({ names: ["姓名"], heading: "家庭主要成员" }), true);
  assert.equal(field({ names: ["请输入号码"], heading: "证件信息" }), true);
  assert.equal(field({ names: ["6 位数字"], remark: "我们给您的手机发了一条短信，请输入其中的 6 位数字" }), true);
});

test("the head of a column and a picture name a field", async () => {
  const check = (...nodes: MiniNode[]) => assertNotUserOnlyField({ executeJavaScript: async (script: string) => miniPage(...nodes).run(script) } as never, "f");
  const row = (...heads: string[]) => el("table", {}, el("tr", {}, ...heads.map((head) => el("th", {}, head))),
    el("tr", {}, ...heads.map((_head, at) => el("td", {}, el("input", at === 1 ? { "data-fill-id": "f" } : {})))));
  await assert.rejects(check(row("姓名", "证件号", "手机")), /sensitive_field/u);
  await check(row("起止时间", "工作单位", "职务"));
  await assert.rejects(check(el("div", {}, el("img", { alt: "身份证号" }), el("input", { "data-fill-id": "f" }))), /sensitive_field/u);
});

test("a text that states the user's own facts is not written, one about such words is", () => {
  for (const text of ["性别：女，出生日期：1999-03-02，做过三年产品。", "我目前月薪 25K，期望 30K。", "我是女生", "男，26 岁，做过三年后端", "My current salary is $90,000"]) {
    assert.notEqual(personalFactIn(text), "", text);
  }
  for (const text of ["按性别为用户分群推荐", "短信验证码为核心的登录改造", "梳理当前薪资结构，输出方案", "期望月薪 30K", "负责婚恋产品的未婚用户增长", "2019 年 3 月至今，负责对账系统"]) {
    assert.equal(personalFactIn(text), "", text);
  }
});
