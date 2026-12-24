import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";

import type { BrowserPageOperator } from "../src/browser/types.js";
import { createBrowserFillFormTool } from "../src/tools/browser/browser-fill-form.js";
import { applicationFrame } from "../src/desktop/main/browser/browser-embedded-form.js";
import { type RawFieldSummary } from "../src/desktop/main/browser/browser-element-summary.js";
import { BrowserMissedFields } from "../src/desktop/main/browser/browser-missed-fields.js";
import { openFieldsOf } from "../src/desktop/main/browser/browser-open-fields.js";
import { buildOverlayPollScript } from "../src/desktop/main/browser/browser-overlay-scripts.js";
import { buildTagElementsScript } from "../src/desktop/main/browser/browser-writer-scripts.js";
import { miniPage, type MiniNode } from "./support/mini-dom.js";

const el = (tag: string, attrs: Record<string, string> = {}, ...children: (MiniNode | string)[]): MiniNode => (
  { tag, attrs, children });
const frameOf = (url: string) => ({ url, origin: new URL(url).origin, isDestroyed: () => false });
const contents = (...urls: string[]) => ({ mainFrame: {
  ...frameOf("https://careers.example.test/jobs/1"), frames: urls.map(frameOf),
} }) as never;

test("a large frame of another site that holds an application form can be opened on its own", () => {
  const greenhouse = "https://boards.greenhouse.io/embed/job_app?token=1";
  assert.equal(applicationFrame(contents(greenhouse), [greenhouse]), greenhouse);
  // A video, a small frame (not among the shown ones) and the site's own frames are no forms.
  assert.equal(applicationFrame(contents("https://video.example.org/embed/a"), ["https://video.example.org/embed/a"]), undefined);
  assert.equal(applicationFrame(contents(greenhouse), []), undefined);
  assert.equal(applicationFrame(contents("https://careers.example.test/apply"), ["https://careers.example.test/apply"]), undefined);
  // The usual address rules hold: nothing but http and https without credentials.
  const withPassword = "https://user:secret@forms.example.org/apply";
  assert.equal(applicationFrame(contents(withPassword), [withPassword]), undefined);
});

test("one call fills every kind of field and names the ones it could not", async () => {
  const calls: string[] = [];
  const write = (name: string) => async (fillId: string, value?: unknown) => {
    if (fillId === "bad") throw new Error("option not found");
    calls.push(`${name} ${fillId} ${String(value ?? "")}`);
    return { label: "", shown: String(value ?? ""), problem: "", newFields: 0 };
  };
  const kinds: Record<string, string> = { name: "text", city: "list", agree: "check", yes: "button", bad: "list" };
  const operator = {
    checkWriteAccess: () => ({ ok: true }), fieldKind: async (id: string) => kinds[id] ?? "missing",
    fillField: write("fill"), selectOption: write("select"), setChecked: write("check"), clickElement: write("click"),
  } as unknown as BrowserPageOperator;
  const tool = createBrowserFillFormTool(operator);
  const result = await (tool.execute as (id: string, args: unknown) => Promise<{ content: { text: string }[] }>)("c", { fields: [
    { fillId: "name", value: "林知夏" }, { fillId: "city", values: ["上海", "深圳"] }, { fillId: "agree", checked: true },
    { fillId: "yes", checked: true }, { fillId: "bad", value: "x" },
  ] });
  assert.deepEqual(calls, ["fill name 林知夏", "select city 上海", "select city 深圳", "check agree true", "click yes "]);
  assert.match(result.content[0]!.text, /option not found/u);
});

test("a field that could not be filled and a personal question are left to the user by name", async () => {
  const field = (change: Partial<RawFieldSummary>): RawFieldSummary => ({
    fillId: "f", elementType: "input", inputType: "text", label: "", placeholder: "", required: false, ...change });
  const open = openFieldsOf([field({ fillId: "g", label: "性别" }), field({ fillId: "n", label: "微博" })]);
  assert.deepEqual(open, [{ label: "性别", personal: true, fillId: "g", reason: "yours" }]);

  const missed = new BrowserMissedFields();
  const target = { tabId: "t", webContents: { executeJavaScript: async () => "城市", isDestroyed: () => false } as never };
  await assert.rejects(missed.watch(target, "c", async () => { throw new Error("nope"); }), /nope/u);
  const list = missed.addTo(open, "t");
  assert.equal(list.length, 2);
  assert.equal(list[1]?.reason, "missed");
  // A required field that is empty because the write failed says so.
  const required = openFieldsOf([field({ fillId: "c", label: "期望城市", required: true })]);
  assert.equal(missed.addTo(required, "t")[0]?.reason, "missed");
  const declared = openFieldsOf([field({ fillId: "d", inputType: "checkbox", text: "我已阅读并同意《隐私声明》", checked: false })]);
  assert.equal(declared[0]?.personal, true);
  // A later write that works takes it off the list.
  await missed.watch(target, "c", async () => 1);
  assert.equal(missed.addTo(open, "t").length, 1);
});

test("chips of a multiple select are its value, not its name", () => {
  const [field] = miniPage(el("div", { class: "form-item" }, el("label", {}, "意向城市"),
    el("div", { class: "el-select__wrapper" },
      el("div", { class: "el-select__selected-item is-tag" }, el("span", { class: "el-tag" }, "上海")),
      el("input", { role: "combobox", "aria-haspopup": "listbox" }))))
    .run<RawFieldSummary[]>(buildTagElementsScript(200));
  assert.equal(field?.label, "意向城市");
});

test("blocks of one question that repeat are numbered", () => {
  const block = (id: string) => el("div", { class: "block" }, el("div", { class: "block-title" }, "获奖经历"),
    el("div", {}, el("label", { for: id }, "奖项名称"), el("input", { id })));
  const fields = miniPage(el("div", {}, block("a"), block("b"))).run<RawFieldSummary[]>(buildTagElementsScript(200));
  assert.notEqual(fields[0]?.section, fields[1]?.section);
});

test("each poll of the review lays the marks out again, also in a window that draws no frame", () => {
  let laidOut = 0;
  const window = { __coolto_review: { relayout: () => { laidOut += 1; } } };
  vm.runInNewContext(buildOverlayPollScript(), { window, document: { getElementById: () => null } });
  assert.equal(laidOut, 1);
});
