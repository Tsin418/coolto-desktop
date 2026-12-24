import assert from "node:assert/strict";
import test from "node:test";

import type { WebContents } from "electron";

import { formStep, looksLikeApplicationForm, saysSent } from "../src/desktop/main/browser/browser-form-page.js";
import { readFormPage } from "../src/desktop/main/browser/browser-form-page-reader.js";

const pageThatAnswers = (value: unknown): WebContents => ({
  isDestroyed: () => false, isCrashed: () => false, once: () => undefined, on: () => undefined, off: () => undefined, removeListener: () => undefined,
  executeJavaScript: async () => value,
}) as unknown as WebContents;

test("a page that answers with anything else than a page cannot break the browser window", async () => {
  const facts = await readFormPage(pageThatAnswers({
    url: "https://hr.example/apply", title: { toString: "x" }, fields: [null, 7, { name: ["姓名"], type: {} }, { name: "手机", type: "text" }],
    buttons: [null, "next", { tagName: 3, text: "下一步", inForm: "yes", href: "javascript:alert(1)" }], lines: [null, { a: 1 }, "投递成功"], hasPassword: "no",
  }));
  assert.deepEqual([facts.title, facts.hasPassword, facts.lines], ["", false, ["", "", "投递成功"]]);
  assert.equal(facts.buttons.at(-1)?.href, "");
  assert.doesNotThrow(() => [looksLikeApplicationForm(facts), formStep(facts.buttons), saysSent(facts.lines)]);
});

test("a page that is still being written is looked at later", async () => {
  for (const value of [null, undefined, "x", { url: 7, fields: [], buttons: [], lines: [] }]) {
    await assert.rejects(readFormPage(pageThatAnswers(value)));
  }
});
