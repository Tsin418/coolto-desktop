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
