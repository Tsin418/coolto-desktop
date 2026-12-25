import assert from "node:assert/strict";
import test from "node:test";

import { fillPageField } from "../src/desktop/main/browser/browser-content-writer.js";
import { miniPage, type MiniNode } from "./support/mini-dom.js";

const contentsOf = (page: ReturnType<typeof miniPage>) => ({
  isDestroyed: () => false, isCrashed: () => false, on: () => undefined, once: () => undefined, off: () => undefined, removeListener: () => undefined,
  getURL: () => "https://jobs.example/apply", executeJavaScript: async (script: string) => page.run(script),
}) as never;

/** A date box that says in its placeholder which order it takes. */
function box(placeholder: string) {
  const input: MiniNode = { tag: "input", attrs: { type: "text", placeholder, "data-fill-id": "f" }, value: "" };
  const page = miniPage({ tag: "div", children: [{ tag: "label", children: ["可到岗日期"] }, input] });
  return { page, value: () => page.document.querySelector("[data-fill-id]")!.value };
}

test("a date goes into a masked box in the order the box asks for", async () => {
  for (const [placeholder, written] of [["dd/mm/yyyy", "01/02/2027"], ["MM-DD-YYYY", "02-01-2027"], ["DD.MM.YYYY", "01.02.2027"]] as const) {
    const { page, value } = box(placeholder);
    await fillPageField(contentsOf(page), "f", "2027-02-01");
    assert.equal(value(), written, placeholder);
  }
});

test("a box that asks for no order, or for the year first, gets the date as given", async () => {
  for (const placeholder of ["", "yyyy-mm-dd", "Pick a date"]) {
    const { page, value } = box(placeholder);
    await fillPageField(contentsOf(page), "f", "2027-02-01");
    assert.equal(value(), "2027-02-01", placeholder);
  }
});
