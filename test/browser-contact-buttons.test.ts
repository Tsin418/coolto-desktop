import assert from "node:assert/strict";
import test from "node:test";

import { evaluateClickTarget, isSubmissionTarget, type ClickTargetHint } from "../src/desktop/main/browser/browser-click-guards.js";
import { buildClickScript } from "../src/desktop/main/browser/browser-writer-actions.js";
import { miniPage, type MiniNode } from "./support/mini-dom.js";

const hint = (text: string, change: Partial<ClickTargetHint> = {}): ClickTargetHint => ({
  tagName: "BUTTON", type: "button", typeAttribute: "button", role: null, ariaLabel: "", text, value: "", name: "", id: "",
  testId: "", title: "", href: "", className: "", download: false, inForm: false, ...change,
});
const allowed = (text: string, change?: Partial<ClickTargetHint>) => evaluateClickTarget(hint(text, change), "https://jobs.example").allow;
const link = (href: string): Partial<ClickTargetHint> => ({ tagName: "A", type: null, typeAttribute: null, href });
const plain = { tagName: "DIV", type: null, typeAttribute: null };

test("a button that contacts a recruiter is left to the user, whatever element it is", () => {
  for (const text of [
    "立即沟通", "继续沟通", "打招呼", "打个招呼", "聊一聊", "和TA聊", "和他聊聊", "跟HR聊一聊", "继续聊", "感兴趣", "我感兴趣", "发简历", "投个简历", "投简历",
    "发附件简历", "交换微信", "交换电话", "换微信", "换电话", "同意交换联系方式", "加微信", "加好友", "联系HR", "立即联系", "立即沟通 (3)", "💬 立即沟通",
    "Connect", "InMail", "Message", "Message Priya Shah", "Invite Priya Shah to connect", "Send InMail", "Chat now", "Contact recruiter", "Connect with the recruiter",
    "追聊", "约聊", "与HR直聊", "微信沟通", "电话沟通", "电话联系", "邀请沟通", "要电话", "求微信", "拨打电话", "在线咨询", "咨询一下", "求内推", "接受面试邀请", "同意",
    "Contact", "Say hi to Priya", "Message the job poster", "Reach out to Priya", "Let's chat", "Chat with us", "Request a call", "Ask for a referral",
  ]) {
    assert.equal(allowed(text), false, `button ${text}`);
    assert.equal(allowed(text, plain), false, `div ${text}`);
    assert.equal(allowed(text, link("javascript:;")), false, `script link ${text}`);
  }
  assert.equal(allowed("立即沟通 李女士 · HR"), false, "more words on the same button");
  assert.equal(allowed("", { ariaLabel: "Invite Priya Shah to connect" }), false, "an icon with a name");
  assert.equal(allowed("Message", link("https://jobs.example/messaging/compose?to=1")), false);
  assert.equal(allowed("Connect", { role: "menuitem", ...plain }), false, "the same action inside a menu");
  assert.match(evaluateClickTarget(hint("立即沟通")).reason!, /用户自己点/u);
});

test("the controlled submit tool does not take such a button for the last step", () => {
  assert.equal(isSubmissionTarget(hint("立即沟通")), false);
  assert.equal(isSubmissionTarget(hint("Connect")), false);
});

test("ordinary links and buttons with similar words stay usable", () => {
  for (const [text, href] of [
    ["感兴趣的职位", "/interested"], ["沟通", "/chat"], ["Messages", "/messaging"], ["Messaging", "/messaging"], ["联系我们", "/contact"],
    ["怎么和HR打招呼", "/help/3"], ["沟通技巧", "/help/4"], ["简历模板", "/templates"], ["Connected apps", "/apps"], ["Contact us", "/contact"],
  ] as const) assert.equal(allowed(text, link(`https://jobs.example${href}`)), true, text);
  for (const text of ["不感兴趣", "已发简历", "打招呼语设置", "聊过的职位", "上传简历", "添加手机号", "更换手机号", "Connect to LinkedIn account", "Message settings", "查看简历"]) {
    assert.equal(allowed(text), true, text);
  }
  assert.equal(allowed("前端工程师 20-35K 深圳 立即沟通", plain), true, "a whole card is not the button inside it");
  assert.equal(allowed("聊天", { role: "tab", ...plain }), true);
  assert.equal(allowed("Contact", link("https://jobs.example/contact")), true);
  for (const text of ["不需要电话通知", "电话面试安排", "咨询行业", "管理咨询", "不同意", "需要微信号码"]) assert.equal(allowed(text), true, text);
  assert.equal(allowed("", { tagName: "TEXTAREA", ariaLabel: "Message", type: null, typeAttribute: null }), true);
  assert.equal(allowed("", { tagName: "INPUT", ariaLabel: "Message", type: "text", typeAttribute: "text" }), true);
});

test("answers of a questionnaire that use the same words can be chosen", () => {
  assert.equal(allowed("感兴趣", { ...plain, role: "option" }), true);
  assert.equal(allowed("感兴趣", { ...plain, role: "radio", inForm: true }), true);
  assert.equal(allowed("感兴趣", { tagName: "LABEL", type: null, typeAttribute: null, inForm: true }), true);
  assert.equal(allowed("Message", { ...plain, isAnswer: true, inForm: true }), true);
  assert.equal(allowed("立即沟通", { ...plain, role: "option" }), false, "a command stays a command");
  assert.equal(allowed("电话联系", { ...plain, isAnswer: true, inForm: true }), true, "how to be reached");
  assert.equal(allowed("同意", { inForm: true }), true, "to a question of the form");
});

/** The hint the page gives for one element of a small page. */
function read(node: MiniNode): ClickTargetHint {
  return miniPage(node).run<ClickTargetHint>(buildClickScript("f", "read"));
}

test("the page says whether an element is one of several answers", () => {
  const choice = (text: string, id?: string): MiniNode =>
    ({ tag: "div", attrs: { class: "opt", ...(id ? { "data-fill-id": id } : {}) }, children: [text] });
  const question = read({ tag: "form", children: [{ tag: "div", children: [choice("感兴趣", "f"), choice("一般"), choice("不感兴趣")] }] });
  assert.equal(question.isAnswer, true);
  assert.equal(evaluateClickTarget(question).allow, true);
  const card = read({ tag: "div", children: [choice("感兴趣", "f"), choice("立即沟通")] });
  assert.equal(card.isAnswer, false);
  assert.equal(evaluateClickTarget(card).allow, false);
});
