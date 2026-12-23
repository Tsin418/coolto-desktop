import assert from "node:assert/strict";
import test from "node:test";

import { pickListOption, type ListPickerHost } from "../src/desktop/main/browser/browser-list-picker.js";
import { buildClickScript } from "../src/desktop/main/browser/browser-writer-actions.js";
import { miniPage, type MiniElement, type MiniNode } from "./support/mini-dom.js";

// A list that already stands open when the pick begins is found all the same.

/**
 * A select as Element UI, Vant and many home-made ones draw it: the list is built once, stays in
 * the page, and is shown and hidden by its style. Nothing links field and list (no aria-controls).
 */
function select() {
  const listStyle: Record<string, string> = { position: "absolute", top: "40", display: "none" };
  let field: MiniElement | undefined;
  const option = (text: string): MiniNode => ({ tag: "li", children: [text], on: { click: () => {
    field!.childNodes.splice(0, field!.childNodes.length, text);
    listStyle.display = "none";
  } } });
  const page = miniPage({ tag: "div", children: [
    { tag: "div", children: ["Degree"] },
    { tag: "div", children: [{
      tag: "div", attrs: { "data-fill-id": "f", tabindex: "0" }, style: { cursor: "pointer" }, children: ["Please select"],
      on: { click: (_event, el) => { field = el; listStyle.display = listStyle.display === "none" ? "block" : "none"; } },
    }] },
  ] }, { tag: "ul", style: listStyle, children: ["Bachelor", "Master", "Doctor"].map(option) });
  const host: ListPickerHost = { check: async () => undefined, run: async <T>(script: string) => page.run<Promise<T>>(script) };
  return { host, page, shows: () => page.document.querySelector("[data-fill-id]")!.innerText, isOpen: () => listStyle.display !== "none" };
}

test("control: a closed list is opened and the entry is picked", async () => {
  const { host, shows } = select();
  assert.equal((await pickListOption(host, "f", "Master")).shown, "Master");
  assert.equal(shows(), "Master");
});

test("a list the model had already opened with a click is still found", async () => {
  const { host, page, shows, isOpen } = select();
  page.run(buildClickScript("f", "click")); // browser_click_element on the field, as models like to do first
  assert.equal(isOpen(), true);
  const result = await pickListOption(host, "f", "Master").catch((error: Error) => error);
  assert.equal(result instanceof Error ? result.message : result.shown, "Master");
  assert.equal(shows(), "Master");
});
