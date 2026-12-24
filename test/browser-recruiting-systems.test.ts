import assert from "node:assert/strict";
import test from "node:test";

import type { WebContents } from "electron";
import { readFormPage } from "../src/desktop/main/browser/browser-form-page-reader.js";
import type { RawFieldSummary } from "../src/desktop/main/browser/browser-element-summary.js";
import { buildFillScript } from "../src/desktop/main/browser/browser-fill-script.js";
import { openFieldsOf } from "../src/desktop/main/browser/browser-open-fields.js";
import { waitForStillForm } from "../src/desktop/main/browser/browser-upload-settle.js";
import { buildTagElementsScript } from "../src/desktop/main/browser/browser-writer-scripts.js";
import { miniPage, type MiniNode } from "./support/mini-dom.js";

// Small structures as common recruiting systems build them.
const el = (tag: string, attrs: Record<string, string> = {}, ...children: (MiniNode | string)[]): MiniNode => (
  { tag, attrs, children });
const read = (...nodes: MiniNode[]) => miniPage(...nodes).run<RawFieldSummary[]>(buildTagElementsScript(200));

test("a drawn box around a native radio is not listed a second time", () => {
  const answer = (id: string, words: string) => el("div", { role: "radio", tabindex: "0" },
    el("label", {}, el("input", { type: "radio", name: "q", id }), el("span", {}, words)));
  const list = read(el("fieldset", { role: "radiogroup", "aria-label": "Eligible to work?" }, answer("y", "YES"), answer("n", "NO")));
  assert.deepEqual(list.map((item) => item.label), ["YES", "NO"]);
});

test("answer cards with no input behind them are named by their question and tell which is picked", () => {
  const card = (words: string, more = "") => ({ ...el("div", { class: `radio-card ${more}` }, words), style: { cursor: "pointer" } });
  const list = read(el("div", {}, el("div", {}, "到岗时间"), el("div", {}, card("随时"), card("一周内", "is-active"))));
  assert.deepEqual(list.map((item) => [item.label, item.text, item.checked]),
    [["随时", "到岗时间", false], ["一周内", "到岗时间", true]]);
});

test("a long heading does not hide the questions under it, and a link asks nothing", () => {
  const field = (change: Partial<RawFieldSummary>): RawFieldSummary =>
    ({ fillId: "f", elementType: "input", label: "", placeholder: "", required: true, ...change });
  const section = "Apply for this job * indicates a required field";
  const open = openFieldsOf([field({ label: "Are you fluent in Dutch?", section }), field({ label: "Current location", section }),
    field({ label: "EEO Policy", elementType: "a", required: false })]);
  assert.deepEqual(open.map((item) => item.label), ["Are you fluent in Dutch?", "Current location"]);
});

test("writing waits while a site is still reading the uploaded resume", async () => {
  const seen = ["calm|", "busy|", "busy|", "calm|a", "calm|a", "calm|a", "calm|a", "calm|a", "calm|b"];
  let looks = 0;
  await waitForStillForm(async () => seen[looks++] ?? null, async () => undefined);
  assert.equal(looks, 8);
});

test("a field that says it offers suggestions is not just typed into", async () => {
  const page = miniPage(el("input", { "data-fill-id": "a", class: "location-input" }));
  const result = await page.run<Promise<{ reason?: string }>>(buildFillScript("a", "Shanghai", true));
  assert.equal(result.reason, "offers_suggestions");
});

test("a name written beside its field still tells that the page is an application form", async () => {
  const item = (label: string) => el("div", {}, el("div", {}, label), el("div", {}, el("input", { type: "text", placeholder: "请输入" })));
  const page = miniPage(item("姓名"), item("邮箱"), item("手机号码"));
  const contents = { isDestroyed: () => false, isCrashed: () => false, once: () => undefined, on: () => undefined, off: () => undefined,
    removeListener: () => undefined, // mini-dom has no tag lookup, which the reader only uses to skip very long pages.
    removeAllListeners: () => undefined, executeJavaScript: async (script: string) => page.run(`document.getElementsByTagName = () => []; var location = { href: "https://hr.example/apply" }; ${script}`) } as unknown as WebContents;
  const facts = await readFormPage(contents);
  assert.deepEqual(facts.fields.map(({ name }) => name), ["姓名", "邮箱", "手机号码"]);
});
