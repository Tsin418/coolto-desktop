import assert from "node:assert/strict";
import test from "node:test";

import { type RawFieldSummary } from "../src/desktop/main/browser/browser-element-summary.js";
import { openFieldsOf } from "../src/desktop/main/browser/browser-open-fields.js";
import { buildTagElementsScript } from "../src/desktop/main/browser/browser-writer-scripts.js";
import { miniPage, type MiniNode } from "./support/mini-dom.js";

// A filled field does not answer another required field that carries the same name.
const el = (tag: string, attrs: Record<string, string> = {}, ...children: (MiniNode | string)[]): MiniNode => (
  { tag, attrs, children });
const field = (change: Partial<RawFieldSummary>): RawFieldSummary => ({
  fillId: "f", elementType: "input", inputType: "text", label: "", placeholder: "", required: true, ...change,
});

test("a required text field stays open although another field of the same name is filled", () => {
  // Start dates of a job and of a school on a page whose blocks have no heading the host knows.
  const open = openFieldsOf([
    field({ fillId: "a", label: "开始时间 *", currentValue: "2020-09" }),
    field({ fillId: "b", label: "开始时间 *" }),
  ]);
  assert.deepEqual(open, [{ label: "开始时间", personal: false, fillId: "b" }]);
});

test("the same through the page script: two cards without a heading, only the first is filled", () => {
  const card = (kind: string, value: string): MiniNode => el("div", { class: `card ${kind}` },
    el("div", {}, el("label", { for: `${kind}-from` }, "Start date"), { ...el("input", { id: `${kind}-from`, required: "" }), value }),
    el("div", {}, el("label", { for: `${kind}-org` }, kind === "job" ? "Company" : "School"),
      { ...el("input", { id: `${kind}-org`, required: "" }), value: "x" }));
  const fields = miniPage(card("job", "2020-09"), card("school", "")).run<RawFieldSummary[]>(buildTagElementsScript(200));
  assert.deepEqual(fields.map((item) => [item.label, item.currentValue ?? ""]),
    [["Start date", "2020-09"], ["Company", "x"], ["Start date", ""], ["School", "x"]]);
  assert.deepEqual(openFieldsOf(fields).map(({ label }) => label), ["Start date"]);
});
