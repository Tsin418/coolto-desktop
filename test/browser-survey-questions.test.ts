import assert from "node:assert/strict";
import test from "node:test";

import { normalizeSummary, type RawFieldSummary } from "../src/desktop/main/browser/browser-element-summary.js";
import { meaningOf } from "../src/desktop/main/browser/browser-next-step.js";
import { openFieldsOf } from "../src/desktop/main/browser/browser-open-fields.js";
import { buildTagElementsScript } from "../src/desktop/main/browser/browser-writer-scripts.js";
import { isUserOnlyStatement } from "../src/browser/user-only-statement.js";
import { isUserOnlyField, isUserOnlyFieldText } from "../src/browser/user-only-field-policy.js";
import { miniPage, type MiniNode } from "./support/mini-dom.js";

// Small structures as common recruiting systems build them.
const el = (tag: string, attrs: Record<string, string> = {}, ...children: (MiniNode | string)[]): MiniNode => (
  { tag, attrs, children });
const read = (...nodes: MiniNode[]) => miniPage(...nodes).run<RawFieldSummary[]>(buildTagElementsScript(200));

test("a group of choices captioned by a label instead of a legend carries its question", () => {
  const choice = (name: string, id: string) => el("div", {}, el("input", { type: "checkbox", id, name }), el("label", { for: id }, name));
  const list = read(el("fieldset", {}, el("label", { for: "nothing" }, "Which of the following communities do you belong to?"),
    choice("Parent", "a"), choice("Veteran", "b")));
  assert.deepEqual(list.map((item) => item.text), Array(2).fill("Which of the following communities do you belong to?"));
  const open = openFieldsOf(list);
  assert.deepEqual(open.map((item) => item.personal), [true]);
  assert.equal("checked" in normalizeSummary(list[0]!), false);
});

test("age, survey answers and a promise that everything is true stay with the user", () => {
  for (const asked of ["What is your current age?", "Age", "年龄", "Are you at least 18 years of age?", "Do you identify as transgender?"]) {
    assert.equal(isUserOnlyFieldText(asked), true, asked);
  }
  for (const asked of ["Manage", "Cover letter", "Agency name"]) assert.equal(isUserOnlyFieldText(asked), false, asked);
  const none = { group: "", autocomplete: "", password: false };
  assert.equal(isUserOnlyField({ ...none, names: ["None of the above"], choices: ["Person with disability", "None of the above"] }), true);
  assert.equal(isUserOnlyStatement("Can you confirm that everything in this application is true and your own work? YES"), true);
  assert.equal(isUserOnlyStatement("Can you confirm that you can start in May? YES"), false);
});

test("a short answer counts as named by a sentence only as a whole word", () => {
  const hint = (text: string) => ({ tagName: "INPUT", type: "radio", role: null, ariaLabel: "", text, value: "", name: "", id: "",
    testId: "", title: "", href: "", className: "", download: false, inForm: false, beside: "Can you confirm that everything in this application is true" });
  assert.equal(meaningOf(hint("on")), "");
});
