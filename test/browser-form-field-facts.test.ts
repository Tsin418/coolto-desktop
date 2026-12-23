import assert from "node:assert/strict";
import test from "node:test";

import { normalizeSummary, type RawFieldSummary } from "../src/desktop/main/browser/browser-element-summary.js";
import { buildTagElementsScript } from "../src/desktop/main/browser/browser-writer-scripts.js";
import { miniPage, type MiniNode } from "./support/mini-dom.js";

const el = (tag: string, attrs: Record<string, string> = {}, ...children: (MiniNode | string)[]): MiniNode => (
  { tag, attrs, children });
const field = (name: string, ...control: MiniNode[]): MiniNode => el("div", {}, el("div", {}, name), el("div", {}, ...control));
const tag = (...nodes: MiniNode[]) =>
  miniPage(...nodes).run<RawFieldSummary[]>(buildTagElementsScript(200)).map(normalizeSummary);

test("a star drawn by the style sheet or in a node of its own marks a required field", () => {
  const starred: MiniNode = { ...el("label", { for: "a" }, "姓名"), style: { "::before": '"*"' } };
  const list = tag(el("div", {}, starred, el("input", { id: "a" })),
    el("div", {}, el("label", { for: "b" }, "Email", el("span", {}, "*")), el("input", { id: "b" })),
    el("div", {}, el("label", { for: "c" }, "Website"), el("input", { id: "c" })));
  assert.deepEqual(list.map((item) => item.required), [true, true, false]);
});

test("trap fields and screen-reader copies are left out, a hidden checkbox with a visible label is not", () => {
  const away: MiniNode = { ...el("input", { name: "fax_number" }), style: { left: "-9999" } };
  const copy: MiniNode = { ...el("div", { role: "listbox" }, el("div", { role: "option" }, "copy")), style: { width: "0", height: "0", overflow: "hidden" } };
  const box: MiniNode = { ...el("input", { type: "checkbox", id: "tc" }), style: { width: "1", height: "1" } };
  const list = tag(away, copy, box, el("label", { for: "tc" }, "I agree"));
  assert.deepEqual(list.map((item) => [item.label, item.checked]), [["I agree", false]]);
});

test("repeated blocks carry their heading and number", () => {
  const block = () => el("div", { class: "card" }, field("学校", el("input")), field("专业", el("input")));
  const list = tag(el("h3", {}, "教育经历"), el("div", {}, block(), block()));
  assert.deepEqual(list.map((item) => `${item.section} ${item.label}`),
    ["教育经历 #1 学校", "教育经历 #1 专业", "教育经历 #2 学校", "教育经历 #2 专业"]);
});

test("a file field is named by its question, not by its buttons and hints", () => {
  const list = tag(el("div", {}, el("div", {}, "Resume/CV *"), el("div", {}, el("button", {}, "Attach"), ", or ",
    el("button", {}, "Paste"), el("div", {}, "Drop a file here"), el("input", { type: "file" }))));
  const file = list.find((item) => item.inputType === "file");
  assert.equal(file?.label, "Resume/CV *");
  assert.equal(file?.required, true);
});

test("a tooltip that repeats the value is not the name of the field", () => {
  const [item] = tag(field("到岗日期", { ...el("input", { title: "2027-02-15" }), value: "2027-02-15" }));
  assert.equal(item?.label, "到岗日期");
});

test("Yes/No buttons are described like radio buttons, with question and state", () => {
  const list = tag(field("Are you authorized to work?", el("button", { class: "_active" }, "Yes"), el("button", {}, "No")));
  assert.deepEqual(list.map((item) => [item.label, item.text, item.checked]),
    [["Yes", "Are you authorized to work?", true], ["No", "Are you authorized to work?", false]]);
});

test("a plain element that adds a block can be reached, a plain card cannot", () => {
  const pointer = { cursor: "pointer" };
  const list = tag(field("公司", el("input")), { ...el("div", {}, "+ 添加工作经历"), style: pointer }, { ...el("div", {}, "公司福利"), style: pointer });
  assert.deepEqual(list.map((item) => item.label), ["公司", "+ 添加工作经历"]);
});

test("a page with many links never pushes a field out of the list", () => {
  const links = Array.from({ length: 250 }, (_, at) => el("a", { href: `/${at}` }, `Job ${at}`));
  const list = tag(...links, field("Email", el("input")));
  assert.equal(list.length, 200);
  assert.ok(list.some((item) => item.label === "Email"));
});

test("answers made of plain elements keep their own text, the question comes from the group", () => {
  const list = tag(el("div", { role: "radiogroup", "aria-label": "Can you work on weekends?" }, el("div", {}, "Can you work on weekends?*"),
    el("div", { role: "radio", "aria-checked": "true" }, "Yes"), el("div", { role: "radio", "aria-checked": "false" }, "No")));
  assert.deepEqual(list.map((item) => [item.label, item.text, item.checked, item.required]),
    [["Yes", "Can you work on weekends?", true, true], ["No", "Can you work on weekends?", false, true]]);
});

test("a field kept only for the keyboard stands for the list a person clicks", () => {
  const hidden: MiniNode = { ...el("input", { "aria-haspopup": "true", role: "button" }), style: { clip: "rect(0px, 0px, 0px, 0px)" } };
  const list = tag(field("School", el("div", {}, { ...el("a", { class: "choice" }, "Please select"), style: { cursor: "pointer" } }, hidden)));
  assert.deepEqual(list.map((item) => [item.elementType, item.label, item.currentValue]), [["input", "School", undefined]]);
});

test("an answer shown in the node that held the placeholder is read, a placeholder is not", () => {
  const select = (text: string) => field("学历", el("div", {}, el("input", { role: "combobox", readonly: "" }),
    el("div", { class: "select__selected-item select__placeholder" }, text)));
  assert.equal(tag(select("硕士研究生"))[0]?.currentValue, "硕士研究生");
  assert.equal(tag(select("请选择"))[0]?.currentValue, undefined);
});

test("the buttons of an editor's toolbar are not answers to its question", () => {
  const list = tag(field("Why this role?*", el("div", {}, el("button", { "aria-pressed": "false" }, "Bold"), el("button", { "aria-pressed": "false" }, "Italic")),
    el("div", {}, el("div", { contenteditable: "true" }, "Because"))));
  assert.deepEqual(list.map((item) => [item.label, item.checked]), [["Bold", undefined], ["Italic", undefined], ["Why this role?*", undefined]]);
});

test("a list named by its label and itself is called by the label alone", () => {
  const list = tag(el("label", { id: "l" }, "Country"), el("div", { id: "s", role: "combobox", "aria-labelledby": "l s" }, "China"));
  assert.deepEqual([list[0]?.label, list[0]?.currentValue], ["Country", "China"]);
});

test("fields scrolled out of view inside a panel are still listed, fields off the page are not", () => {
  const above = (name: string): MiniNode => ({ ...el("input", { "aria-label": name }), style: { top: "-300" } });
  const panel: MiniNode = { ...el("div", {}, el("div", {}, above("Name"))), scrollTop: 600 };
  assert.deepEqual(tag(panel).map((item) => item.label), ["Name"]);
  assert.deepEqual(tag(el("div", {}, above("trap"))).map((item) => item.label), []);
});

test("a list drawn beside the page's own hidden select is found by its question", () => {
  const native: MiniNode = { ...el("select", {}, el("option", {}, "x")), style: { display: "none" } };
  const drawn: MiniNode = { ...el("a", { tabindex: "0" }, el("span", {}, "请选择")), style: { cursor: "pointer" } };
  const list = tag(field("了解渠道", native, el("div", {}, drawn)));
  assert.deepEqual(list.map((item) => [item.elementType, item.label]), [["other", "了解渠道"]]);
});

test("a labelled switch does not take over the star of the question before it", () => {
  const list = tag(el("div", {}, el("div", {}, "＊是否有亲属", el("button", {}, "是"), el("button", {}, "否"))),
    el("label", {}, el("button", { role: "switch", "aria-checked": "false" }, " "), "接受岗位调剂"));
  assert.deepEqual(list.filter((item) => item.role === "switch").map((item) => [item.label, item.required]), [["接受岗位调剂", false]]);
});

test("text that is not drawn does not name a field", () => {
  const hidden: MiniNode = { ...el("div", {}, "请选择 校园宣讲 朋友推荐"), style: { display: "none" } };
  const drawn: MiniNode = { ...el("a", { tabindex: "0" }, el("span", {}, "请选择")), style: { cursor: "pointer" } };
  const list = tag(el("div", {}, el("div", {}, "＊了解渠道"), el("div", {}, hidden, drawn)));
  assert.deepEqual(list.map((item) => [item.label, item.required]), [["＊了解渠道", true]]);
});

test("a control built from a link without an address is not described as a link", () => {
  const drawn: MiniNode = { ...el("a", { tabindex: "0" }, "请选择"), style: { cursor: "pointer" } };
  const list = tag(field("了解渠道", drawn), el("a", { href: "https://example.test/privacy" }, "Privacy"));
  assert.deepEqual(list.map((item) => item.elementType).sort(), ["a", "other"]);
});

test("the title inside a web component names and marks the field beside it", () => {
  const parts = tag(el("form", {}, el("h2", {}, "Personal information"),
    { ...el("spl-dropzone", { label: "Resume" }), shadow: [el("div", { class: "title" }, "Resume*"), el("div", {}, el("input", { type: "file" }))] }));
  assert.deepEqual(parts.map((item) => [item.label, item.required]), [["Resume", true]]);
});
