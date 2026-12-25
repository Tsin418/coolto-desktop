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

test("the open tab may have a class of its own in front, and names of places on the page need no open one", () => {
  const nav = (...items: MiniNode[]) => el("ul", { class: "resume-nav" }, ...items);
  assert.equal(evidenceOf(nav(el("li", { class: "active p" }, "在线简历"), it("li", { class: "p" }, "附件简历"))).part, "tab");
  assert.equal(evidenceOf(nav(el("li", { class: "tab on" }, "职位描述"), it("li", { class: "tab" }, "公司介绍"))).part, "tab");
  assert.equal(evidenceOf(nav(el("li", {}, "在线简历"), it("li", {}, "附件简历"))).part, "", "none is open");
  const anchors = (href: string) => el("nav", {}, el("a", { href: "#overview" }, "Overview"), it("a", { href }, "Benefits"));
  assert.equal(evidenceOf(anchors("#benefits")).part, "tab");
  for (const href of ["#", "#/benefits", "/benefits"]) assert.notEqual(evidenceOf(anchors(href)).part, "tab", href);
});

test("the line over a row is read for tabs, cards and chips, also from outside their box", () => {
  const card = (text: string, make: typeof it = el) => make("li", { class: "job-card" }, text);
  assert.equal(evidenceOf(el("p", {}, "求职状态（招聘方可见）"), el("div", { role: "tablist" }, el("div", { role: "tab", "aria-selected": "true" }, "暂不考虑"), it("div", { role: "tab" }, "随时到岗"))).over, "求职状态（招聘方可见）");
  assert.equal(evidenceOf(el("h3", {}, "选择岗位"), el("ul", {}, card("前端"), card("后端", it))).over, "选择岗位");
  assert.equal(evidenceOf(el("div", {}, el("span", {}, "薪资"), el("b", {}, "不限"), it("b", {}, "15-20K"))).over, "薪资");
});

const hand = { cursor: "pointer" };
const styled = (node: MiniNode): MiniNode => ({ ...node, style: hand });

test("one of a list in a window carries its title, a button in it does not", () => {
  const list = (...more: MiniNode[]) => evidenceOf(window(el("h4", {}, "选择城市"), el("ul", {}, styled(it("li", {}, "成都")), styled(el("li", {}, "武汉"))), ...more));
  assert.deepEqual((({ part, asked }) => ({ part, asked }))(list()), { part: "pick", asked: "选择城市" });
  assert.equal(evidenceOf(window(el("h4", {}, "选择城市"), it("button", {}, "完成"), el("button", {}, "取消"))).part, "");
  assert.equal(evidenceOf(window(el("h4", {}, "选择城市"), styled(it("li", {}, "成都")))).part, "", "one of one is no choice");
});

test("a list that opens below its field belongs to it, one elsewhere on the page does not", () => {
  const field = el("div", { class: "form-item" }, el("label", {}, "期望行业"), styled(el("div", { class: "s-select", "data-fill-id": "open" }, "请选择")));
  const list = (cls: string) => el("div", { class: cls }, el("ul", {}, styled(it("li", {}, "互联网")), styled(el("li", {}, "金融"))));
  const partOf = (...children: MiniNode[]) => miniPage(...children).run<ClickTargetHint>(buildClickHintScript("it", [], "open")).evidence!.part;
  assert.equal(partOf(field, list("dropdown")), "entry");
  assert.equal(partOf(field, list("sidebar")), "");
  assert.equal(partOf(field, el("p", {}, "其他"), list("dropdown")), "");
});

test("a day is known by its whole date, a month by the head of its calendar, an arrow by its class", () => {
  const day = (name: string) => evidenceOf(el("div", { role: "grid" }, it("button", { "aria-label": name }, "15"))).part;
  for (const name of ["choose Tuesday 15 June 2027", "Choose Wednesday, June 15th, 2027", "15 June 2027", "2027年6月15日", "2027年6月15日 星期二", "2027-06-15"]) assert.equal(day(name), "day", name);
  for (const name of ["Tuesday 15 June 2027, 3 slots available", "Book Tuesday 15 June 2027", "6月15日 可预约", "15"]) assert.equal(day(name), "", name);
  const head = (cls: string, text: string) => evidenceOf(el("div", { class: cls }, it("span", { role: "button" }, text))).part;
  for (const [cls, text] of [["el-date-picker__header", "2024 年"], ["ant-picker-header", "9月"], ["MuiPickersCalendarHeader-root", "June 2027"]] as const) assert.equal(head(cls, text), "page", cls);
  assert.equal(head("header", "2024 年"), "");
  assert.equal(head("ant-picker-header", "确认 9月"), "");
  const arrow = (list: string, item: string, text = "›") => evidenceOf(el("ul", { class: list }, el("li", { class: item }, it("button", { "aria-label": "right" }, text)))).part;
  assert.equal(arrow("ant-pagination", "ant-pagination-next"), "page");
  assert.equal(arrow("pagination", "next"), "page");
  assert.equal(arrow("exam", "next"), "", "no pager");
  assert.equal(arrow("ant-pagination", "ant-pagination-next", "提交"), "");
});

test("numbers are days in a calendar, not in a scale", () => {
  const numbers = (from: number, to: number, cls: string) => evidenceOf(el("div", { class: cls }, ...Array.from({ length: to - from + 1 }, (_, i) => (i === 5 ? it : el)("span", {}, String(from + i))))).part;
  assert.equal(numbers(1, 30, "days"), "day");
  assert.equal(numbers(1, 31, "x"), "day", "a whole month needs no name");
  assert.equal(numbers(0, 23, "time-picker"), "day", "the hours of a picker");
  const alone = (cls: string, style = {}) => evidenceOf({ ...el("div", { class: cls }, ...Array.from({ length: 30 }, (_, i) => (i === 5 ? it : el)("span", {}, String(1 + i)))), style }).alone;
  assert.deepEqual([alone("calendar"), alone("date-picker"), alone("calendar", { position: "absolute" })], ["day", "", ""], "one that has opened is not alone");
  for (const cls of ["nps", "scale", "candidate-rating"]) assert.equal(numbers(0, 10, cls), "", cls);
});

test("the heading of a button is the last one before it, not the first of the page", () => {
  const near = evidenceOf(el("main", {}, el("h1", {}, "个人中心"), el("section", {}, el("h3", {}, "谁可以看到我"), el("p", {}, "x".repeat(200)), it("button", {}, "保存")), el("h3", {}, "教育经历"))).near;
  assert.match(near, /谁可以看到我/u);
  assert.match(evidenceOf(el("h1", {}, "个人中心"), el("h3", {}, "谁可以看到我"), el("label", {}, "所有招聘者"), it("button", {}, "保存")).near, /谁可以看到我/u, "also where no box holds them");
  assert.doesNotMatch(evidenceOf(el("div", {}, el("h1", {}, "个人中心"), el("h3", {}, "谁可以看到我"), el("p", {}, "x".repeat(200)), it("button", {}, "保存"), el("h3", {}, "教育经历"))).near, /个人中心|教育经历/u);
});

test("a heading with a number opens its part, and pay without a question only filters", () => {
  assert.equal(evidenceOf(el("div", { class: "group" }, it("button", { "aria-expanded": "false" }, "Engineering (12)"))).part, "fold");
  assert.equal(evidenceOf(el("div", { class: "group" }, it("button", { "aria-expanded": "false" }, "更多操作"))).part, "");
  const row = (texts: string[], ...before: MiniNode[]) => evidenceOf(el("section", {}, ...before, el("div", { class: "chips" }, ...texts.map((text, at) => styled((at ? el : it)("span", { class: "chip" }, text)))))).part;
  assert.equal(row(["15-20K", "20-30K", "50K以上"]), "filter");
  assert.equal(row(["15-20K", "20-30K"], el("p", {}, "期望薪资")), "answer", "a question about it");
  assert.notEqual(row(["3个月", "12个月"]), "filter", "as long as a membership lasts");
});

test("the words of a card do not grow together", () => {
  const job = evidenceOf(it("a", { href: "#t" }, el("span", {}, "Customer Success Manager"), el("span", {}, "Stockholm")));
  assert.deepEqual([job.part, job.asked], ["card", "Customer Success Manager Stockholm"]);
});
