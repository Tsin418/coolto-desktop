import assert from "node:assert/strict";
import test from "node:test";

import { fillPageField } from "../src/desktop/main/browser/browser-content-writer.js";
import { miniPage } from "./support/mini-dom.js";

const contentsOf = (page: ReturnType<typeof miniPage>) => ({
  isDestroyed: () => false, isCrashed: () => false, on: () => undefined, once: () => undefined, off: () => undefined, removeListener: () => undefined,
  getURL: () => "https://jobs.example/apply", executeJavaScript: async (script: string) => page.run(script),
}) as never;

test("a field named by the text before it is filled when the framework left a comment in between", async () => {
  const page = miniPage({ tag: "div", children: [
    { tag: "div", children: ["所在城市"] }, { tag: "#comment" },
    { tag: "input", attrs: { type: "text", "data-fill-id": "f" }, value: "" },
  ] });
  const outcome = await fillPageField(contentsOf(page), "f", "上海");
  assert.equal(outcome.label, "所在城市");
  assert.equal(page.document.querySelector("[data-fill-id]")!.value, "上海");
});
