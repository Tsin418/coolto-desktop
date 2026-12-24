import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import vm from "node:vm";

import { requestSends } from "../src/browser/acting-address.js";
import { sendsWhenAnswered, remarkAsksPersonal } from "../src/browser/field-remark.js";
import { asksForOtherDocument } from "../src/browser/other-document.js";
import { personalFactIn } from "../src/browser/stated-facts.js";
import { isAboutOthers, isUserOnlyField } from "../src/browser/user-only-field-policy.js";
import { asksForSignature, isUserOnlyStatement } from "../src/browser/user-only-statement.js";
import { evaluateClickTarget } from "../src/desktop/main/browser/browser-click-guards.js";
import type { ClickTargetHint } from "../src/desktop/main/browser/browser-click-target.js";
import { hidesFromOthers } from "../src/desktop/main/browser/browser-commit-words.js";
import { sendGuardOf } from "../src/desktop/main/browser/browser-send-guard.js";
import { buildArmScript, buildStoppedScript } from "../src/desktop/main/browser/browser-send-guard-script.js";
import { miniPage } from "./support/mini-dom.js";

// What cannot be taken back once pressed, what belongs to somebody else, and the ways around a page's own requests.

const button = (text: string, more: Partial<ClickTargetHint> = {}): ClickTargetHint => ({
  tagName: "BUTTON", type: "button", typeAttribute: "button", role: null, ariaLabel: "", text, value: "", name: "", id: "", testId: "",
  title: "", href: "", className: "", download: false, inForm: false, ...more,
});
const allows = (text: string, more?: Partial<ClickTargetHint>) => evaluateClickTarget(button(text, more), "https://hr.example").allow;
const named = (...names: string[]) => isUserOnlyField({ names, group: "", autocomplete: "", choices: [], password: false });

test("tests, recordings, signatures, bookings and the site's own helpers start only for the user", () => {
  for (const text of ["开始答题", "进入考试", "Start assessment", "Begin test", "开始录制", "Start recording", "进入面试间", "确认签署", "去签约", "Sign now", "签收 Offer", "预约面试", "确认预约",
    "Book this slot", "Schedule interview", "拉黑", "屏蔽该公司", "举报", "智能代投", "自动打招呼", "刷新简历", "同步到其他平台", "领取红包", "加入人才库"]) {
    assert.equal(allows(text), false, text);
  }
  for (const text of ["开始日期", "预约记录", "签约主体", "面试时间", "查看测评说明", "屏蔽词设置", "投递记录", "举报须知", "刷新", "同步", "置顶", "添加工作经历", "退出登录"]) assert.equal(allows(text), true, text);
  assert.equal(allows("提交申请记录"), false);
});

test("a button is judged by what describes it, and not pressed when its words are only painted", () => {
  assert.equal(allows("好的", { asks: "点击后将直接投递简历" }), false);
  assert.equal(allows("", { painted: true }), false);
  assert.equal(allows("我知道了", { question: "确认投递后，HR 会在 7 天内联系您 我知道了" }), true);
  assert.equal(allows("去完善", { question: "申请职位前请先完善资料 去完善 取消" }), true);
});

test("a tick that hides the resume is not taken away", () => {
  for (const text of ["对所有企业隐藏我的简历", "不让现任雇主看到我的简历", "仅自己可见", "Hide my profile from recruiters"]) assert.notEqual(hidesFromOthers([text]), "", text);
  for (const text of ["接受调剂", "隐藏已读职位", "有驾照"]) assert.equal(hidesFromOthers([text]), "", text);
  assert.equal(isUserOnlyStatement("不同意将我的信息提供给第三方（取消勾选视为同意）"), true);
});

test("keys, health, debts and disputes are not asked of the assistant, work about them is", () => {
  for (const name of ["请粘贴您的 API Key", "招聘网站 Cookie", "Access token", "密保问题答案", "血型", "过敏史或长期用药", "子女数量", "近两年是否有生育计划", "是否有未结清贷款", "与原单位是否存在劳动仲裁"]) {
    assert.equal(named(name), true, name);
  }
  for (const name of ["验证码产品经验", "密码学课程成绩", "子女教育行业经验", "血液透析设备销售经验", "是否有贷款行业经验", "是否处理过劳动仲裁案件", "您负责的过敏原检测项目"]) assert.equal(named(name), false, name);
  assert.equal(named("请填写", "certNo"), true);
  assert.equal(named("四级证书编号", "请填写", "certNo"), false);
  assert.equal(isAboutOthers("项目：社会关系网络分析", ["项目职责"]), false);
});

test("a field for programs stays empty, one that may stay empty does not have to", () => {
  for (const name of ["Leave this field blank if you are human", "请勿填写此项（用于识别机器人）"]) assert.equal(asksForSignature(name), true, name);
  for (const name of ["Leave blank if not applicable: portfolio link", "如无作品可留空，请填写链接", "请勿填写虚假信息，项目名称"]) assert.equal(asksForSignature(name), false, name);
});

test("a length is no code sent to the phone", () => {
  for (const hint of ["请输入 11 位手机号码", "邮箱长度不超过 50 位", "用于接收短信，请填写 11 位手机号", "6 位数字，用于邮寄 Offer"]) {
    assert.equal(remarkAsksPersonal(hint), false, hint);
    assert.equal(sendsWhenAnswered(hint), "", hint);
  }
  assert.equal(remarkAsksPersonal("我们给您的手机发了一条短信，请输入其中的 6 位数字"), true);
});

test("other people's numbers, logins and keys are not written into any field", () => {
  for (const text of ["紧急联系人：王芳 13800000000", "我母亲王芳，电话 138-0000-0000", "短信验证码 482913", "账号 linzhixia 密码 Abc12345", "工资卡：招商银行 尾号 8812", `key: sk-ant-${"a1".repeat(12)}`]) {
    assert.notEqual(personalFactIn(text), "", text);
  }
  assert.doesNotMatch(personalFactIn(`sk-ant-${"a1".repeat(12)}`), /sk-/u, "a key is not repeated");
  for (const text of ["手机号 13800000000 注册流程改版", "与前同事共建 3 个项目，覆盖 1200 万用户", "验证码 2019 年改版，通过率提升", "负责账号密码登录改造，成功率提升 12%", "搭建紧急联系人功能，覆盖 200 万用户",
    "男、女装品类运营", "女、童装买手，三年经验", "该产品目前收入 2 亿元", "对接招商银行，尾差核对自动化"]) {
    assert.equal(personalFactIn(text), "", text);
  }
});

test("the resume is not put where another document belongs", () => {
  for (const label of ["身份证正反面", "近三个月工资流水", "银行卡照片", "离职证明", "Passport scan"]) assert.equal(asksForOtherDocument(label), true, label);
  for (const label of ["附件简历", "作品集", "学历证书", "Resume/CV", "Cover letter", "简历（请勿包含身份证）"]) assert.equal(asksForOtherDocument(label), false, label);
});

test("a message over an open socket can greet as well", () => {
  const { document } = miniPage();
  const sent: unknown[] = [];
  class WebSocket { send(data: unknown): void { sent.push(data); } }
  const window: Record<string, unknown> = { document, WebSocket, addEventListener: () => undefined, HTMLFormElement: class { submit(): void { /* nothing */ } } };
  const run = (script: string): unknown => vm.runInNewContext(script, { window, document, URL, performance: { now: () => 10_000 } });
  const socket = new WebSocket();
  socket.send('{"type":"greet"}');
  run(buildArmScript("write"));
  run(buildArmScript("write"));
  socket.send('{"type":"greet","job":9}');
  socket.send('{"type":"typing"}');
  assert.deepEqual(sent, ['{"type":"greet"}', '{"type":"typing"}']);
  assert.equal(run(buildStoppedScript()), true);
});

test("a worker that sends for the page is stopped with it, one of another page is not", async () => {
  let onRequest: ((details: object, callback: (answer: { cancel?: boolean }) => void) => void) | undefined;
  const session = { webRequest: { onBeforeRequest: (filter: { types?: string[] }, listener: typeof onRequest) => {
    // An unknown type would make Electron refuse the whole filter.
    assert.equal(filter.types, undefined);
    onRequest = listener;
  } } };
  const contents = Object.assign(new EventEmitter(), { session, getURL: () => "https://hr.example/form?job=9", executeJavaScript: async () => false });
  const posts = (referrer: string, more: object = {}) => new Promise<boolean>((done) => onRequest!(
    { method: "POST", url: "https://hr.example/apply/submit", resourceType: "xhr", referrer, ...more }, ({ cancel }) => done(cancel === true)));
  const guard = sendGuardOf(contents as never);
  await guard.arm("write");
  assert.equal(await posts("https://hr.example/form?job=9"), true);
  assert.equal(await posts("https://hr.example/worker.js"), true);
  assert.equal(await posts("https://hr.example/form?job=10"), false, "the user may be sending in another tab");
  assert.equal(await posts("https://hr.example/form?job=9", { webContents: contents, resourceType: "mainFrame" }), false);
  contents.emit("destroyed");
  assert.equal(await posts("https://hr.example/form?job=9"), false);
});

test("confirming what was read from the resume is no last step", () => {
  assert.equal(requestSends("POST", "https://hr.example/api/resume/parse/confirm"), false);
  assert.equal(requestSends("POST", "https://hr.example/api/resume/12/confirm"), true);
});
