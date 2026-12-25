import assert from "node:assert/strict";
import test from "node:test";

import { buildTagElementsScript } from "../src/desktop/main/browser/browser-writer-scripts.js";
import { MiniElement, miniPage, type MiniNode } from "./support/mini-dom.js";

const COUNT = 150;

/** A form built from web components, each drawing its own label and field, as some application sites do. */
const component = (at: number): MiniNode => ({ tag: "x-field", shadow: [{ tag: "div", children: [
  { tag: "x-label", shadow: [{ tag: "span", children: [`Question ${at}`] }] },
  { tag: "input", attrs: { type: "text", "aria-label": `Question ${at}` }, value: "" },
] }] });

test("a page of many web components is read without comparing every component with every box", async () => {
  const page = miniPage({ tag: "form", children: Array.from({ length: COUNT }, (_, at) => component(at)) });
  const contains = MiniElement.prototype.contains;
  let asked = 0;
  MiniElement.prototype.contains = function (other) { asked += 1; return contains.call(this, other); };
  try {
    const fields = await page.run<{ label: string }[]>(buildTagElementsScript(200));
    assert.equal(fields.length, COUNT);
    assert.equal(fields.at(-1)!.label, `Question ${COUNT - 1}`);
  } finally { MiniElement.prototype.contains = contains; }
  assert.ok(asked < COUNT * 100, `asked ${asked} times`);
});

test("the clickable box around a component's own field is not listed as a second field", async () => {
  const page = miniPage({ tag: "form", children: [{ tag: "div", children: ["Vorname"] }, {
    tag: "div", style: { cursor: "pointer" }, children: [{ tag: "x-input", shadow: [{ tag: "input", attrs: { type: "text", "aria-label": "Vorname" }, value: "" }] }],
  }] });
  const fields = await page.run<{ elementType: string; label: string }[]>(buildTagElementsScript(20));
  assert.deepEqual(Array.from(fields, ({ elementType, label }) => `${elementType} ${label}`), ["input Vorname"]);
});

test("the words a web component draws inside a label or a button are not listed as controls", async () => {
  const drawn = (text: string): MiniNode => ({ tag: "x-text", shadow: [{ tag: "span", style: { cursor: "pointer" }, children: [text] }] });
  const page = miniPage({ tag: "form", children: [
    { tag: "div", children: ["Persönliche Angaben"] },
    { tag: "label", style: { cursor: "pointer" }, children: [drawn("Vorname")] },
    { tag: "input", attrs: { type: "text", "aria-label": "Vorname" }, value: "" },
    { tag: "div", children: ["Telefonnummer"] },
    { tag: "button", attrs: { type: "button", "aria-label": "Country code" }, children: [drawn("+49")] },
  ] });
  const fields = await page.run<{ elementType: string; label: string }[]>(buildTagElementsScript(20));
  assert.deepEqual(Array.from(fields, ({ elementType }) => elementType), ["input", "button"]);
});
