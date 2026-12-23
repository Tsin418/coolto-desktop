import assert from "node:assert/strict";
import test from "node:test";

import { pickListOption, type ListPickerHost } from "../src/desktop/main/browser/browser-list-picker.js";
import { miniPage, type MiniElement, type MiniNode } from "./support/mini-dom.js";

/**
 * A multiple select as antd, Element, MUI and Workday draw it: the field shows the chosen entries,
 * the list stays open, every entry carries aria-selected, and a click on a chosen entry takes it
 * out again.
 */
function multiSelect(chosen: string[]) {
  const all = ["Python", "Go", "Rust"];
  const picked = new Set(chosen);
  const listStyle: Record<string, string> = { position: "absolute", top: "40", display: "none" };
  let field: MiniElement | undefined;
  const show = () => { field!.childNodes.splice(0, field!.childNodes.length, [...picked].join(", ")); };
  const option = (text: string): MiniNode => ({
    tag: "div", attrs: { role: "option", "aria-selected": String(picked.has(text)) }, children: [text],
    on: { click: (_event, el) => {
      if (picked.has(text)) picked.delete(text); else picked.add(text);
      el.setAttribute("aria-selected", String(picked.has(text)));
      show();
    } },
  });
  const page = miniPage({ tag: "div", children: [
    { tag: "div", children: ["Skills"] },
    { tag: "div", children: [{
      tag: "div", attrs: { "data-fill-id": "f", role: "combobox", tabindex: "0" }, style: { cursor: "pointer" },
      children: [chosen.join(", ")],
      on: { click: (_event, el) => { field = el; listStyle.display = listStyle.display === "none" ? "block" : "none"; } },
    }] },
  ] }, { tag: "div", attrs: { role: "listbox" }, style: listStyle, children: all.map(option) });
  const host: ListPickerHost = { check: async () => undefined, run: async <T>(script: string) => page.run<Promise<T>>(script) };
  return { host, picked };
}

test("the picker itself works on this page: an entry that is not chosen yet is added", async () => {
  const { host, picked } = multiSelect(["Python", "Go"]);
  const result = await pickListOption(host, "f", "Rust");
  assert.deepEqual([...picked], ["Python", "Go", "Rust"]);
  assert.equal(result.shown, "Python, Go, Rust");
});

test("selecting an entry that is already chosen keeps it chosen", async () => {
  const { host, picked } = multiSelect(["Python", "Go"]);
  // The model repeats a call, or the resume import had already chosen the entry.
  const result = await pickListOption(host, "f", "Python").catch((error: Error) => error);
  assert.deepEqual([...picked], ["Python", "Go"], `Python was taken out; the tool answered: ${
    result instanceof Error ? result.message : `selected, field shows "${result.shown}"`}`);
});
