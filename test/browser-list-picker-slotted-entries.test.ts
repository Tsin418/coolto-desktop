import assert from "node:assert/strict";
import test from "node:test";

import { pickListOption, type ListPickerHost } from "../src/desktop/main/browser/browser-list-picker.js";
import { miniPage, type MiniNode } from "./support/mini-dom.js";

/** An entry whose words are handed into a web component: the drawn row itself has no text. */
const entry = (text: string): MiniNode => ({ tag: "x-item", children: [text], shadow: [
  { tag: "div", attrs: { role: "option" }, on: { click: (_, el) => {
    (el.getRootNode() as { host: typeof el }).host.ownerDocument.querySelector("[data-fill-id]")!.value = text;
  } }, children: [{ tag: "slot" }] },
] });

test("the entries of a list built from web components are read by the words handed into them", async () => {
  const page = miniPage({ tag: "div", children: [
    { tag: "div", children: ["Country code"] },
    { tag: "input", attrs: { type: "text", readonly: "", role: "combobox", "aria-controls": "codes", "data-fill-id": "f" }, value: "" },
    { tag: "div", attrs: { role: "listbox", id: "codes" }, children: [entry("China +86"), entry("Chile +56")] },
  ] });
  const host: ListPickerHost = { check: async () => undefined, run: async <T>(script: string) => page.run<T>(script) };
  const picked = await pickListOption(host, "f", "China");
  assert.equal(picked.shown, "China +86");
});

test("a drop-down of a web component, whose entries are handed into its panel, is read", async () => {
  // Each entry is a component of its own, as in real drop-downs.
  const option = (text: string): MiniNode => ({ tag: "x-option", shadow: [{ tag: "div", attrs: { role: "option" }, on: { click: (_, el) => {
    (el.getRootNode() as { host: typeof el }).host.parentElement!.shadowRoot!.querySelector("[data-fill-id]")!.value = text;
  } }, children: [text] }] });
  const page = miniPage({ tag: "div", children: [
    { tag: "div", children: ["Country code"] },
    { tag: "x-dropdown", children: [option("China +86"), option("Chile +56")], shadow: [
      { tag: "input", attrs: { type: "text", readonly: "", role: "combobox", "aria-controls": "codes", "data-fill-id": "f" }, value: "" },
      { tag: "div", attrs: { role: "listbox", id: "codes" }, children: [{ tag: "slot" }] },
    ] },
  ] });
  const host: ListPickerHost = { check: async () => undefined, run: async <T>(script: string) => page.run<T>(script) };
  await assert.doesNotReject(pickListOption(host, "f", "China"));
});

test("what a component's button shows through a slot counts as the field's answer", async () => {
  const option = (text: string): MiniNode => ({ tag: "div", attrs: { role: "option" }, on: { click: (_, el) => {
    const host = el.parentElement!;
    host.childNodes.splice(0, 1, text);
  } }, children: [text] });
  const page = miniPage({ tag: "div", children: [
    { tag: "div", children: ["Country code"] },
    { tag: "x-select", children: ["+49", option("China +86"), option("Chile +56")], shadow: [
      { tag: "button", attrs: { type: "button", role: "combobox", "aria-controls": "codes", "data-fill-id": "f" }, children: [{ tag: "slot" }] },
      { tag: "div", attrs: { role: "listbox", id: "codes" }, children: [{ tag: "slot" }] },
    ] },
  ] });
  const host: ListPickerHost = { check: async () => undefined, run: async <T>(script: string) => page.run<T>(script) };
  const picked = await pickListOption(host, "f", "China");
  assert.match(picked.shown, /China \+86/u);
});

test("a button that shows only a flag says by its title which country was taken", async () => {
  const option = (text: string): MiniNode => ({ tag: "li", attrs: { role: "option" }, on: { click: (_, el) => {
    el.ownerDocument.querySelector("button")!.setAttribute("title", text);
  } }, children: [`${text} +86`] });
  const page = miniPage({ tag: "div", children: [
    { tag: "div", children: ["Phone"] },
    { tag: "button", attrs: { type: "button", title: "Sweden", "aria-haspopup": "listbox", "aria-controls": "codes", "data-fill-id": "f" } },
    { tag: "ul", attrs: { role: "listbox", id: "codes" }, children: [option("China")] },
  ] });
  const host: ListPickerHost = { check: async () => undefined, run: async <T>(script: string) => page.run<T>(script) };
  assert.equal((await pickListOption(host, "f", "China")).shown, "China");
});
