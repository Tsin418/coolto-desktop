import assert from "node:assert/strict";
import test from "node:test";

import { isUserOnlyField, type PageFieldDescriptor } from "../src/browser/user-only-field-policy.js";
import type { RawFieldSummary } from "../src/desktop/main/browser/browser-element-summary.js";
import { openFieldsOf } from "../src/desktop/main/browser/browser-open-fields.js";
import { buildFieldDescriptorScript } from "../src/desktop/main/browser/browser-user-only-fields.js";
import { buildTagElementsScript } from "../src/desktop/main/browser/browser-writer-scripts.js";
import { miniPage, type MiniNode } from "./support/mini-dom.js";

// The caption of a whole block must not hide what a single question in it asks.

const el = (tag: string, attrs: Record<string, string> = {}, ...children: (MiniNode | string)[]): MiniNode => ({ tag, attrs, children });
const pick = (type: "radio" | "checkbox", name: string, answer: string, id?: string) =>
  el("label", {}, el("input", { type, name, "aria-label": answer, ...(id ? { "data-fill-id": id } : {}) }), answer);
const onlyUser = (id: string, ...nodes: MiniNode[]) => {
  const field = miniPage(...nodes).run<PageFieldDescriptor | null>(buildFieldDescriptorScript(id));
  return !!field && isUserOnlyField(field);
};
const read = (...nodes: MiniNode[]) => miniPage(...nodes).run<RawFieldSummary[]>(buildTagElementsScript(200));
const text = (label: string) => el("div", {}, el("label", {}, label), el("input", { type: "text" }));

for (const caption of [el("legend", {}, "Application questions"), el("h3", {}, "Application questions")]) {
  test(`a question inside a block captioned by <${caption.tag}> is read by its own words`, () => {
    const block = (...asked: MiniNode[]) => el("fieldset", {}, caption, ...asked);
    const travel = el("div", {}, el("p", {}, "Can you travel?"), pick("radio", "t", "Yes", "t"), pick("radio", "t", "No"));
    const personal = el("div", {}, el("p", {}, "Do you have a disability?"), pick("radio", "d", "Yes, I do", "d"), pick("radio", "d", "No, I do not"));
    assert.equal(onlyUser("d", block(travel, personal)), true);
    assert.equal(onlyUser("t", block(travel, personal)), false);
    assert.deepEqual(read(block(travel, personal)).map((item) => item.text),
      ["Can you travel?", "Can you travel?", "Do you have a disability?", "Do you have a disability?"]);
  });
}

test("a tick beside a survey question of the same block is still the Agent's to fill in", () => {
  const block = el("fieldset", {}, el("legend", {}, "其他信息"), text("微信号"),
    el("div", {}, el("p", {}, "是否接受"), pick("checkbox", "a", "出差", "a"), pick("checkbox", "a", "加班")),
    el("div", {}, el("p", {}, "身份"), pick("checkbox", "b", "退役军人", "b"), pick("checkbox", "b", "以上都不是", "n")));
  assert.equal(onlyUser("a", block), false);
  assert.equal(onlyUser("b", block), true);
  assert.equal(onlyUser("n", block), true);
});

test("one answer among personal ones is personal, whatever it says itself", () => {
  const card = (answer: string, id: string) => ({ ...el("div", { class: "radio-card", "data-fill-id": id }, answer), style: { cursor: "pointer" } });
  assert.equal(onlyUser("c", el("div", {}, card("男", "a"), card("女", "b"), card("保密", "c"))), true);
  assert.equal(onlyUser("c", el("div", {}, card("随时", "a"), card("一周内", "b"), card("保密", "c"))), false);
});

test("the words of a drawn box count for the native one inside it", () => {
  for (const role of ["checkbox", "switch"]) {
    const box = (label: string) => el("div", { role, "aria-label": label }, el("input", { type: "checkbox", "data-fill-id": "i" }));
    assert.equal(onlyUser("i", box("I agree to the privacy policy")), true, role);
    assert.equal(onlyUser("i", box("Open to remote work")), false, role);
  }
});

test("a drawn select for a personal question is on the list of what the user answers", () => {
  const field = { fillId: "f", elementType: "button", role: "combobox", label: "Select your gender", text: "Select your gender", placeholder: "", required: false };
  assert.deepEqual(openFieldsOf([field] as RawFieldSummary[]).map((item) => item.personal), [true]);
});

test("one of several alike elements is called by its own words, or by the question over them", () => {
  const chip = (text: string): MiniNode => ({ ...el("span", { class: "chip" }, text), style: { cursor: "pointer" } });
  const labels = (...nodes: MiniNode[]) => read(...nodes).map((item) => item.label);
  assert.deepEqual(labels(el("div", { class: "chips" }, chip("15-20K"), chip("20-30K"))), ["15-20K", "20-30K"]);
  const cell = (cls: string, text: string, style = {}): MiniNode => ({ ...el("div", { class: cls, tabindex: "0" }, text), style });
  assert.deepEqual(labels(el("div", {}, el("div", { class: "col" }, "出生日期"), cell("col p", "请选择", { cursor: "pointer" }))), ["出生日期"], "the name of a field may look like the field");
  assert.deepEqual(labels(el("section", {}, el("p", {}, "期望行业"), el("div", {}, ...["游戏", "医疗"].map((text) => ({ ...chip(text), attrs: { class: "item" } }))))), ["期望行业", "期望行业"]);
});
