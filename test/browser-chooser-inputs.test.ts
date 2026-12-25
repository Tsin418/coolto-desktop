import assert from "node:assert/strict";
import test from "node:test";

import { fillPageField } from "../src/desktop/main/browser/browser-content-writer.js";
import { readFieldKind } from "../src/desktop/main/browser/browser-field-kind.js";
import { miniPage, type MiniNode } from "./support/mini-dom.js";

const contentsOf = (page: ReturnType<typeof miniPage>) => ({
  isDestroyed: () => false, isCrashed: () => false, on: () => undefined, once: () => undefined, off: () => undefined, removeListener: () => undefined,
  getURL: () => "https://jobs.example/apply", executeJavaScript: async (script: string) => page.run(script),
}) as never;

/** A box that can be typed into, but keeps only what is picked from the list it opens. */
const boxed = (placeholder: string, container: string) => miniPage({ tag: "div", children: [
  { tag: "div", children: ["最高学历"] },
  { tag: "label", attrs: { class: container }, children: [{ tag: "input", attrs: { type: "text", placeholder, "data-fill-id": "f" }, value: "" }] },
] } satisfies MiniNode);

test("a box of a select component that asks to choose is answered from its list, not typed into", async () => {
  for (const [placeholder, container] of [["请选择", "kit-Select-container"], ["Select...", "form-dropdown"]] as const) {
    const page = boxed(placeholder, container);
    assert.equal(await readFieldKind(contentsOf(page), "f"), "list", placeholder);
    await assert.rejects(fillPageField(contentsOf(page), "f", "本科"), /opens_a_list/u);
    assert.equal(page.document.querySelector("[data-fill-id]")!.value, "");
  }
});

test("a box that also takes a text of one's own, or stands in no list component, is typed into", async () => {
  for (const [placeholder, container] of [["请选择或输入学校", "kit-Select-container"], ["请选择", "field"], ["姓名", "kit-Select-container"]] as const) {
    const page = boxed(placeholder, container);
    assert.equal(await readFieldKind(contentsOf(page), "f"), "text", `${placeholder} in ${container}`);
  }
});
