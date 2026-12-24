import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";

import { normalizeAgentKeypress } from "../src/desktop/main/browser/browser-agent-interactions.js";
import { normalizeAgentNavigationUrl } from "../src/desktop/main/browser/browser-agent-navigation.js";
import { evaluateClickTarget, type ClickTargetHint } from "../src/desktop/main/browser/browser-click-guards.js";
import { buildClickScript } from "../src/desktop/main/browser/browser-writer-actions.js";

// Every case here pressed a button that submits, applies, greets or signs in, in a real Electron page.
const hint = (patch: Partial<ClickTargetHint>): ClickTargetHint => ({
  tagName: "BUTTON", type: "button", typeAttribute: "button", role: null, ariaLabel: "", text: "", value: "",
  name: "", id: "", testId: "", title: "", href: "", className: "", download: false, inForm: false, ...patch,
});
const allowed = (patch: Partial<ClickTargetHint>) => evaluateClickTarget(hint(patch), "https://jobs.example").allow;

/** Just enough of a page for the script that describes a click. */
class El {
  parentElement: El | null = null;
  children: El[] = [];
  shadowRoot = null;
  assignedSlot: El | null = null;
  className = "";
  id = "";
  value?: string;
  type?: string;
  form: El | null = null;
  control: El | null = null;
  constructor(readonly tagName: string, readonly attrs: Record<string, string> = {}, readonly own = "", children: El[] = []) {
    this.className = attrs.class ?? "";
    if (tagName === "BUTTON" || tagName === "INPUT") { this.type = attrs.type ?? (tagName === "BUTTON" ? "submit" : "text"); this.value = attrs.value ?? ""; }
    for (const child of children) { child.parentElement = this; this.children.push(child); }
  }
  get innerText(): string { return [this.own, ...this.children.map((child) => child.innerText)].filter(Boolean).join(" "); }
  get textContent(): string { return this.innerText; }
  get childNodes(): El[] { return this.children; }
  get ownerDocument() {
    return { defaultView: { getComputedStyle: () => ({ cursor: "auto", content: "none" }) }, querySelectorAll: () => [], getElementById: () => null };
  }
  getRootNode() { return {}; }
  getAttribute(name: string) { return this.attrs[name] ?? null; }
  hasAttribute(name: string) { return name in this.attrs; }
  matches(selector: string) { return selector.includes(`[role="${this.attrs.role}"]`); }
  closest(selector: string): El | null {
    const hit = selector === "form" ? this.tagName === "FORM" : selector.startsWith("label") && this.tagName === "LABEL";
    return hit ? this : this.parentElement?.closest(selector) ?? null;
  }
  querySelectorAll(selector: string): El[] {
    const all = this.children.flatMap((child) => [child, ...child.querySelectorAll("*")]);
    if (selector === "*") return all;
    return all.filter((item) => selector.toUpperCase().split(",").includes(item.tagName) || item.attrs["data-fill-id"] !== undefined && selector.includes("data-fill-id"));
  }
  querySelector(selector: string) { return this.querySelectorAll(selector)[0] ?? null; }
}
const read = (page: El) => vm.runInNewContext(buildClickScript("x", "read"), { document: page, window: {} }) as ClickTargetHint;
const judged = (...page: El[]) => evaluateClickTarget(read(new El("BODY", {}, "", page)), "https://jobs.example").allow;
const fill = { "data-fill-id": "x" };

test("a harmless word inside a submit button, a link or a label still presses what is around it", () => {
  assert.equal(judged(new El("BUTTON", { type: "submit" }, "", [new El("B", { ...fill, role: "listitem" }, "好的")])), false);
  assert.equal(judged(new El("A", { href: "#x" }, "投递简历", [new El("I", { ...fill, role: "button" }, "确定")])), false);
  assert.equal(judged(new El("DIV", { onclick: "" }, "立即投递", [new El("SPAN", { ...fill, role: "button" }, "好")])), false);
  const label = new El("LABEL", { ...fill, role: "button" }, "确定");
  label.control = new El("INPUT", { type: "submit" });
  assert.equal(judged(label), false);
});

test("the text of a card does not block the small button on it", () => {
  const card = "已有 120 人投递，申请截止 12 月 30 日，负责申请流程的前端开发和维护工作，要求三年以上经验";
  const on = (text: string) => judged(new El("A", { href: "/job/1" }, card, [new El("BUTTON", { ...fill, type: "button" }, text)]));
  assert.equal(on("收藏"), true);
  assert.equal(on("提交"), false);
});

test("a button that shows only an icon is judged by its picture's names", () => {
  const icon = (...children: El[]) => judged(new El("BUTTON", { ...fill, type: "button" }, "", children));
  assert.equal(icon(new El("IMG", { alt: "立即沟通" })), false);
  assert.equal(icon(new El("I", { class: "fa fa-paper-plane" })), false);
  assert.equal(icon(new El("svg", {}, "", [new El("use", { href: "#icon-send" })])), false);
  assert.equal(icon(new El("I", { class: "icon-close" })), true);
});

test("other names, developer names and addresses that act are refused", () => {
  assert.equal(allowed({ text: "→", says: ["提交申请"] }), false);
  assert.equal(allowed({ text: "确定", id: "btnSubmit" }), false);
  assert.equal(allowed({ text: "确定", className: "btn btn-submit" }), false);
  assert.equal(allowed({ tagName: "A", text: "查看", href: "https://jobs.example/do/submit?resume=1" }), false);
  assert.equal(allowed({ tagName: "A", text: "查看", href: "https://jobs.example/jobs/12?from=apply" }), true);
  assert.equal(allowed({ text: "确定", id: "submittedDate" }), true);
});

test("words are read as a person reads them", () => {
  for (const text of ["提 交 申 请", "提\n交", "提\u200b交", "Sub\u00admit application", "應徵", "送出申請", "立即溝通", "S U B M I T"]) {
    assert.equal(allowed({ text }), false, JSON.stringify(text));
  }
});

test("a plain element that says only the last step is a button; content with that word is not", () => {
  const plain = { tagName: "DIV", type: null, typeAttribute: null };
  for (const text of ["完成", "我要报名", "Finish"]) assert.equal(allowed({ ...plain, text }), false, text);
  assert.equal(allowed({ ...plain, text: "已完成学业" }), true);
  assert.equal(allowed({ ...plain, text: "完成", isAnswer: true }), true);
});

test("OK is refused in a window that asks whether to send, and works in any other", () => {
  assert.equal(allowed({ text: "确定", question: "确定要投递该职位吗？ 取消 确定" }), false);
  assert.equal(allowed({ text: "Yes", question: "Submit application? Yes No" }), false);
  assert.equal(allowed({ text: "确定", question: "选择城市 北京 上海 确定" }), true);
});

test("only the user signs in", () => {
  for (const text of ["登录", "微信登录", "Sign in", "Continue with Google", "注册账号"]) assert.equal(allowed({ text }), false, text);
  assert.equal(allowed({ tagName: "A", text: "登录", href: "https://jobs.example/login" }), true, "this only opens the page");
  assert.equal(allowed({ tagName: "A", text: "使用 Google 登录", href: "https://jobs.example/auth" }), false);
  assert.equal(allowed({ text: "退出登录" }), true);
});

test("keys and addresses are no way around the click rules", () => {
  for (const modifiers of [["alt"], ["alt", "shift"], ["control"], ["meta"]] as const) {
    assert.throws(() => normalizeAgentKeypress({ key: "q", modifiers: [...modifiers] }), /组合键/u);
  }
  assert.deepEqual(normalizeAgentKeypress({ key: "a", modifiers: ["control"] }), { key: "a", modifiers: ["control"] });
  for (const url of ["https://jobs.example/apply/submit", "https://jobs.example/job?action=apply&id=1", "https://jobs.example/doApply?id=1"]) {
    assert.throws(() => normalizeAgentNavigationUrl(url), /只能|不能打开/u, url);
  }
  assert.equal(normalizeAgentNavigationUrl("https://jobs.example/apply/12"), "https://jobs.example/apply/12");
});
