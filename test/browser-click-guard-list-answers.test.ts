import assert from "node:assert/strict";
import test from "node:test";

import { evaluateClickTarget, type ClickTargetHint } from "../src/desktop/main/browser/browser-click-guards.js";
import { pickListOption, type ListPickerHost } from "../src/desktop/main/browser/browser-list-picker.js";
import { buildClickScript } from "../src/desktop/main/browser/browser-writer-actions.js";
import { miniPage, type MiniElement, type MiniNode } from "./support/mini-dom.js";

// Choosing an answer is not sending the form, even when the answer contains a word such as post or 提交.

/** A select drawn by the page; the host judges trigger and entries as BrowserPageOperatorImpl.#entryCheck does. */
function select(label: string, entries: string[]) {
  const listStyle: Record<string, string> = { position: "absolute", top: "40", display: "none" };
  let field: MiniElement | undefined;
  const option = (text: string): MiniNode => ({ tag: "div", attrs: { role: "option" }, children: [text], on: { click: () => {
    field!.childNodes.splice(0, field!.childNodes.length, text);
    listStyle.display = "none";
  } } });
  const page = miniPage({ tag: "div", children: [
    { tag: "div", children: [label] },
    { tag: "div", children: [{
      tag: "div", attrs: { "data-fill-id": "f", role: "combobox", tabindex: "0" }, style: { cursor: "pointer" }, children: ["Select..."],
      on: { click: (_event, el) => { field = el; listStyle.display = listStyle.display === "none" ? "block" : "none"; } },
    }] },
  ] }, { tag: "div", attrs: { role: "listbox" }, style: listStyle, children: entries.map(option) });
  const host: ListPickerHost = {
    run: async <T>(script: string) => page.run<Promise<T>>(script),
    check: async (id) => {
      const guard = evaluateClickTarget(page.run<ClickTargetHint>(buildClickScript(id, "read")), "https://jobs.example");
      if (!guard.allow) throw new Error(guard.reason);
    },
  };
  return { host, shows: () => page.document.querySelector("[data-fill-id]")!.innerText };
}

test("control: an ordinary answer of a drawn list is picked", async () => {
  const { host, shows } = select("Highest level of education", ["High School", "Bachelor's Degree", "Post Graduate"]);
  await pickListOption(host, "f", "Bachelor's Degree");
  assert.equal(shows(), "Bachelor's Degree");
});

for (const [label, entries, value] of [
  ["Highest level of education", ["High School", "Bachelor's Degree", "Post Graduate"], "Post Graduate"],
  ["How did you hear about us?", ["LinkedIn", "LinkedIn post", "Friend"], "LinkedIn post"],
  ["是否需要申请工作签证", ["无需签证", "需要申请工作签证"], "需要申请工作签证"],
  ["当前状态", ["在职", "已提交离职"], "已提交离职"],
] as const) {
  test(`an answer of a list is an answer and sends nothing: "${value}"`, async () => {
    const { host, shows } = select(label, [...entries]);
    const result = await pickListOption(host, "f", value).then(() => "selected", (error: Error) => error.message);
    assert.equal(result, "selected");
    assert.equal(shows(), value);
  });
}

test("a button, or an answer that reads as a command, is still left to the user", () => {
  const hint = (text: string, change: Partial<ClickTargetHint> = {}): ClickTargetHint => ({
    tagName: "DIV", type: null, typeAttribute: null, role: "option", ariaLabel: "", text, value: "", name: "", id: "",
    testId: "", title: "", href: "", className: "", download: false, inForm: true, ...change,
  });
  for (const text of ["提交", "立即投递", "确认提交申请", "Submit", "Submit my application", "Apply now →"]) {
    assert.equal(evaluateClickTarget(hint(text)).allow, false, text);
  }
  const button = { tagName: "BUTTON", type: "button", typeAttribute: "button" };
  assert.equal(evaluateClickTarget(hint("Submit and pay", button)).allow, false);
  assert.equal(evaluateClickTarget(hint("已提交离职", { role: null })).allow, false);
});
