import assert from "node:assert/strict";
import test from "node:test";

import { buildClickHintScript } from "../src/desktop/main/browser/browser-click-hint-script.js";
import type { ClickTargetHint, PressEvidence } from "../src/desktop/main/browser/browser-click-target.js";
import { miniPage, type MiniNode } from "./support/mini-dom.js";

// What the page itself shows an element to be. A label alone, such as role="tab", proves nothing.

const el = (tag: string, attrs: Record<string, string> = {}, ...children: (MiniNode | string)[]): MiniNode => ({ tag, attrs, children });
const it = (tag: string, attrs: Record<string, string>, ...children: (MiniNode | string)[]) => el(tag, { "data-fill-id": "it", ...attrs }, ...children);
const evidenceOf = (...children: MiniNode[]): PressEvidence => miniPage(...children).run<ClickTargetHint>(buildClickHintScript("it", [], null)).evidence!;
const field = (label: string) => el("input", { "aria-label": label });
const window = (...children: (MiniNode | string)[]): MiniNode => ({ ...el("div", { role: "dialog" }, ...children), style: { position: "fixed", width: "420px", height: "300px" } });

test("options and radio buttons answer the question of their group", () => {
  const { part, asked } = evidenceOf(el("ul", { role: "listbox", "aria-label": "最高学历" }, it("li", { role: "option" }, "本科"), el("li", { role: "option" }, "硕士")));
  assert.equal(part, "choice");
  assert.match(asked, /最高学历/u);
  assert.equal(evidenceOf(field("姓名"), it("div", { role: "menuitemradio" }, "就这份")).part, "", "one of one is no choice");
});

test("a tab needs others beside it, of which one is open", () => {
  const tabs = (...open: string[]) => el("div", { role: "tablist" }, ...["社会招聘", "海外岗位", "我们的故事"].map((name, i) =>
    (i === 1 ? it : el)("button", { role: "tab", "aria-selected": String(open.includes(name)) }, name)));
  assert.equal(evidenceOf(tabs("社会招聘")).part, "tab");
  assert.equal(evidenceOf(tabs()).part, "");
  assert.equal(evidenceOf(el("div", { role: "tablist" }, it("button", { role: "tab" }, "就这份"))).part, "");
});

test("a day stands among the days of its month, a page number in its pager", () => {
  const month = (...days: number[]) => el("table", {}, el("tr", {}, ...days.map((day) => (day === 17 ? it : el)("td", {}, String(day)))));
  assert.equal(evidenceOf(month(...Array.from({ length: 31 }, (_, i) => i + 1))).part, "day");
  assert.equal(evidenceOf(month(16, 17)).part, "");
  assert.equal(evidenceOf(el("ul", { class: "ant-pagination" }, el("li", {}, "1"), it("li", {}, "2"))).part, "page");
});

test("a window tells what it is about, and whether there is something to choose", () => {
  const picker = evidenceOf(field("姓名"), window(el("h3", {}, "选择城市"), el("input", { type: "checkbox", "aria-label": "上海" }), el("input", { type: "checkbox", "aria-label": "北京" }), it("button", { type: "button" }, "确定")));
  assert.equal(picker.picks, true);
  assert.match(picker.title, /选择城市/u);
  const entry = evidenceOf(window(el("h3", {}, "添加教育经历"), field("学校"), field("专业"), it("button", { type: "button" }, "确定")));
  assert.equal(entry.typed, 2);
  assert.equal(entry.picks, false);
});

test("cancel closes a window or a form, and may take something back in a list", () => {
  assert.equal(evidenceOf(window(el("p", {}, "确认删除？"), it("button", { type: "button" }, "取消"))).closes, true);
  assert.equal(evidenceOf(el("ul", {}, el("li", {}, "前端工程师 审核中", it("button", { type: "button" }, "取消")), el("li", {}, "产品经理 审核中"))).closes, false);
});

test("what cannot be read is no evidence", () => {
  const { part, picks, closes, filters } = evidenceOf(el("p", {}, "这份职位适合你"), it("button", { type: "button" }, "就这份"));
  assert.deepEqual({ part, picks, closes, filters }, { part: "", picks: false, closes: false, filters: false });
});

test("a tick is told from one of several, and a switch always stands for itself", () => {
  const box = (label: string, attrs: Record<string, string> = {}) => el("label", {}, (attrs.id ? it : el)("input", { type: "checkbox", ...attrs }), label);
  assert.equal(evidenceOf(el("fieldset", {}, el("legend", {}, "擅长"), box("Java", { id: "x" }), box("Go"))).alone, "");
  assert.equal(evidenceOf(el("section", {}, box("加入投递清单", { id: "x" }))).alone, "tick");
  assert.equal(evidenceOf(el("ul", {}, el("li", {}, it("button", { role: "switch", "aria-checked": "false" }, "自动打招呼")), el("li", {}, el("button", { role: "switch", "aria-checked": "false" }, "消息推送")))).alone, "switch");
  assert.equal(evidenceOf(el("section", {}, it("input", { type: "radio", name: "a" }))).alone, "");
});

test("a conversation is known by its box, its name, or the field to write in", () => {
  const reply = it("li", {}, "可以的");
  assert.equal(evidenceOf(el("div", { class: "im-chat" }, el("ul", {}, reply))).chat, true);
  assert.equal(evidenceOf(el("div", { role: "log" }, reply)).chat, true);
  assert.equal(evidenceOf(el("div", { "aria-label": "与招聘者的对话" }, reply)).chat, true);
  assert.equal(evidenceOf(el("div", {}, el("ul", {}, reply), el("textarea", { placeholder: "请输入消息，按回车发送" }))).chat, true);
  assert.equal(evidenceOf(el("form", { class: "apply-form" }, el("ul", {}, reply), el("textarea", { placeholder: "请输入自我介绍" }))).chat, false);
  assert.equal(evidenceOf(el("div", { class: "form-item-message" }, reply)).chat, false, "the message of a field");
});

test("whether something else sends is told from the buttons beside it", () => {
  const list = it("select", {}, el("option", {}, "中文简历"));
  assert.equal(evidenceOf(list).sends, false);
  assert.equal(evidenceOf(list, el("button", {}, "投递")).sends, true);
  assert.equal(evidenceOf(window(list), el("button", {}, "投递")).sends, false, "not the one behind the window");
});

test("what stands beside a button is read, and the heading of its part", () => {
  assert.match(evidenceOf(el("div", { class: "friend" }, el("span", {}, "王经理（HR）"), it("button", {}, "添加"))).near, /王经理/u);
  assert.match(evidenceOf(el("section", {}, el("h3", {}, "工作经历"), el("div", {}, it("button", {}, "添加")))).near, /工作经历/u);
  assert.match(evidenceOf(el("p", {}, "加载失败"), it("button", {}, "重试")).near, /加载失败/u);
});

test("days to choose from, answers with their question in the same box, and entries of a picker", () => {
  const plain = (...texts: string[]) => el("div", {}, el("p", {}, "每周可实习天数"), ...texts.map((text, i) => (i ? el : it)("button", { type: "button" }, text)));
  assert.equal(evidenceOf(plain("3天", "4天", "5天")).part, "answer");
  assert.equal(evidenceOf(plain("我可以", "聊聊看", "下次吧")).part, "", "plain buttons are no answers");
  const picker = (...inner: MiniNode[]) => el("div", { class: "van-picker" }, el("div", {}, el("button", {}, "取消"), el("span", {}, "选择学历"), it("button", {}, "确认")), ...inner);
  assert.equal(evidenceOf(picker()).title, "选择学历");
});

test("code for any part of a click is read, also that of the card around a button", () => {
  const codeOf = (...children: MiniNode[]) => miniPage(...children).run<ClickTargetHint>(buildClickHintScript("it", [], null)).code;
  assert.match(codeOf(it("button", { onmousedown: "applyJob(3)" }, "查看详情"))!, /applyJob/u);
  assert.match(codeOf(el("div", { onclick: "applyJob(3)" }, el("h3", {}, "测试工程师"), it("button", {}, "查看详情")))!, /applyJob/u);
  assert.equal(codeOf(el("div", {}, it("button", {}, "查看详情")), el("div", { onclick: "applyJob(3)" })), "");
});

test("a heading that opens, the arrow of a pager and a lone link to a job say what they are", () => {
  assert.equal(evidenceOf(el("h3", {}, it("button", { "aria-expanded": "false" }, "Engineering (12 openings)"))).part, "fold");
  assert.equal(evidenceOf(el("div", { class: "faq" }, it("div", { role: "button", "aria-expanded": "false" }, "多久会有结果？"))).part, "fold");
  assert.equal(evidenceOf(el("div", {}, it("button", { "aria-expanded": "false" }, "更多操作"))).part, "");
  assert.equal(evidenceOf(el("ul", { class: "ant-pagination" }, el("li", {}, "1"), el("li", {}, "2"), el("li", {}, it("button", {}, "›")))).part, "page");
  assert.equal(evidenceOf(el("div", {}, it("button", {}, "›"))).part, "");
  assert.deepEqual((({ part, asked }) => ({ part, asked }))(evidenceOf(it("div", { role: "link" }, "算法工程师 深圳"))), { part: "card", asked: "算法工程师 深圳" });
});

test("the pages of a form are counted above its questions, those of a document are not", () => {
  const next = it("button", { type: "button" }, "下一页");
  const stepsOf = (...children: MiniNode[]) => miniPage(...children).run<ClickTargetHint>(buildClickHintScript("it", [], null)).steps!.filter((line) => line === "near: 第 1 页 / 共 4 页");
  const count = el("p", {}, "第 1 页 / 共 4 页");
  assert.deepEqual(stepsOf(el("main", {}, count, field("姓名"), next)), ["near: 第 1 页 / 共 4 页"]);
  assert.deepEqual(stepsOf(el("main", {}, el("div", {}, count, el("canvas")), field("姓名"), next)), []);
  assert.deepEqual(stepsOf(el("main", {}, el("div", { class: "pdf-viewer" }, count), field("姓名"), next)), []);
  assert.deepEqual(stepsOf(el("main", {}, el("ul", {}, el("li", {}, "前端工程师")), count, el("p", {}, "共 12 个职位"), next)), [], "a list, no form");
});

test("what is suggested between the messages and the box to write in belongs to the chat", () => {
  const box = (label: string) => el("div", { contenteditable: "true", role: "textbox", "aria-label": label });
  const offer = (...around: [MiniNode, MiniNode]) => evidenceOf(around[0], el("div", { class: "offers" }, it("button", {}, "No, thanks")), around[1]).chat;
  assert.equal(offer(el("div", { role: "log" }, "Hi"), el("p", {}, "x")), true);
  assert.equal(offer(el("p", {}, "x"), box("Write a message")), true);
  assert.equal(offer(el("p", {}, "x"), box("Notes")), false);
  assert.equal(offer(el("p", {}, "x"), el("input", { placeholder: "Reply…" })), true);
  assert.equal(offer(el("p", {}, "x"), el("input", { placeholder: "回复邮箱" })), false);
  assert.equal(evidenceOf(el("div", { class: "msg-panel" }, it("button", {}, "Later"))).chat, true);
});

test("a cross that stands in every row of a list is told from the one of a window", () => {
  const row = (title: string, cross: MiniNode) => el("li", {}, title, cross);
  assert.equal(evidenceOf(el("ul", {}, row("前端工程师", it("button", {}, "×")), row("后端工程师", el("button", {}, "×")))).rows, true);
  assert.equal(evidenceOf(el("ul", {}, row("提示", it("button", {}, "×")), el("li", {}, "其他"))).rows, false);
  assert.equal(evidenceOf(el("div", {}, it("button", {}, "×"))).rows, false);
});
