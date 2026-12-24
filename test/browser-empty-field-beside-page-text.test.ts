import assert from "node:assert/strict";
import test from "node:test";

import { type RawFieldSummary } from "../src/desktop/main/browser/browser-element-summary.js";
import { openFieldsOf } from "../src/desktop/main/browser/browser-open-fields.js";
import { buildTagElementsScript } from "../src/desktop/main/browser/browser-writer-scripts.js";
import { miniPage, type MiniNode } from "./support/mini-dom.js";

// Help texts, counters, messages and captions around an empty input are not what was entered into it.
const el = (tag: string, attrs: Record<string, string> = {}, ...children: (MiniNode | string)[]): MiniNode => (
  { tag, attrs, children });
const raw = (...nodes: MiniNode[]) => miniPage(...nodes).run<RawFieldSummary[]>(buildTagElementsScript(200));

// A form item as antd / Element / Bootstrap draw it: the label in one column, the input in a
// wrapper of its own, and the help text or the "required" message below the input.
const item = (id: string, name: string, below: MiniNode): MiniNode => el("div", { class: "form-item" },
  el("label", { for: id }, name),
  el("div", { class: "control" }, el("div", { class: "control-input" }, el("input", { id, required: "" })), below));

const named = (open: ReturnType<typeof openFieldsOf>) => open.map(({ label, personal }) => ({ label, personal }));

test("the help text below an empty text input is not its value", () => {
  const [field] = raw(item("phone", "Phone", el("div", { class: "form-text" }, "Include the country code")));
  assert.equal(field?.label, "Phone");
  assert.equal(field?.currentValue, undefined);
});

test("a character counter beside an empty text input is not its value", () => {
  const [field] = raw(el("div", { class: "form-item" }, el("label", { for: "t" }, "Title"),
    el("div", { class: "control" }, el("span", { class: "affix-wrapper" }, el("input", { id: "t", required: "" }),
      el("span", { class: "suffix" }, "0 / 20")))));
  assert.equal(field?.currentValue, undefined);
});

test("an empty required field with the page's own message below it is still listed as open", () => {
  const fields = raw(item("name", "Name", el("div", { class: "invalid-feedback" }, "This field is required")));
  assert.deepEqual(named(openFieldsOf(fields)), [{ label: "Name", personal: false }]);
});

test("an empty input inside its own <label> has no value", () => {
  const [field] = raw(el("label", {}, "Full name", el("input", { name: "name", required: "" })));
  assert.equal(field?.label, "Full name");
  assert.equal(field?.currentValue, undefined);
});

test("an empty input in a Lever-style question (label around caption and field) has no value and stays open", () => {
  const fields = raw(el("li", { class: "application-question" }, el("label", {},
    el("div", { class: "application-label" }, "Email", el("span", { class: "required" }, "\u2731")),
    el("div", { class: "application-field" }, el("input", { type: "email", name: "email", required: "" })))));
  assert.equal(fields[0]?.currentValue, undefined);
  assert.deepEqual(named(openFieldsOf(fields)), [{ label: "Email", personal: false }]);
});

// The same reading is the list picker's proof that a pick arrived.
import { pickListOption, type ListPickerHost } from "../src/desktop/main/browser/browser-list-picker.js";

test("a pick that never reached the field is not claimed because the page says 'required' below it", async () => {
  const listStyle: Record<string, string> = { position: "absolute", top: "60", display: "none" };
  const message: Record<string, string> = { display: "none" };
  // The component does not take the click (it wants a real mouse, or its request failed) and just closes.
  const option = (text: string): MiniNode => ({ ...el("div", { role: "option" }, text), on: { click: () => { listStyle.display = "none"; } } });
  const input: MiniNode = { ...el("input", { id: "school", role: "combobox", "data-fill-id": "f", required: "" }),
    on: { click: () => { listStyle.display = "block"; }, blur: () => { message.display = "block"; } } };
  const page = miniPage(el("div", { class: "form-item" }, el("label", { for: "school" }, "School"),
    el("div", { class: "control" }, el("div", { class: "control-input" }, input),
      { ...el("div", { class: "invalid-feedback" }, "This field is required"), style: message })),
  { ...el("div", { role: "listbox" }, option("MIT"), option("Stanford")), style: listStyle });
  const host: ListPickerHost = { check: async () => undefined, run: async <T>(script: string) => page.run<Promise<T>>(script) };
  const result = await pickListOption(host, "f", "MIT").then((picked) => `selected, shown: ${picked.shown}`, (error: Error) => error.message);
  assert.equal(page.document.querySelector("input")!.value, "", "nothing was selected");
  assert.match(result, /not_selected/u);
});
