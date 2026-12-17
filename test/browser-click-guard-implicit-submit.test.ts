import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";

import {
  evaluateClickTarget,
  isSubmissionTarget,
  type ClickTargetHint,
} from "../src/desktop/main/browser/browser-click-guards.js";
import { buildClickScript } from "../src/desktop/main/browser/browser-writer-actions.js";

// HTML gives <button> without a type, or with an invalid type, the Submit Button state, so
// target.click() submits its form owner. The click guard must treat it like type=submit.
interface ButtonSpec {
  tag?: string;
  typeAttribute?: string;
  normalizedType?: string;
  text: string;
  formOwner?: "ancestor" | "form-attribute" | "none";
}

function readHint(spec: ButtonSpec): ClickTargetHint {
  const form = { tagName: "FORM" };
  const attrs = new Map<string, string>([["data-fill-id", "fid-1"]]);
  if (spec.typeAttribute !== undefined) attrs.set("type", spec.typeAttribute);
  const owner = spec.formOwner ?? "none";
  const button = {
    tagName: spec.tag ?? "BUTTON", innerText: spec.text, textContent: spec.text, value: "",
    id: "", href: undefined, className: "", shadowRoot: null,
    type: spec.normalizedType ?? "submit",
    form: owner === "none" ? null : form,
    getAttribute: (name: string) => attrs.get(name) ?? null,
    hasAttribute: (name: string) => attrs.has(name),
    closest: (selector: string) => selector === "form" && owner === "ancestor" ? form : null,
  };
  const document = { querySelectorAll: () => [button] };
  return vm.runInNewContext(buildClickScript("fid-1", "read"), { document }) as ClickTargetHint;
}

test("a <button> with no type inside a form is refused as an implicit submit", () => {
  for (const text of ["确定", "保存", "Save", "Done", "OK"]) {
    const hint = readHint({ text, formOwner: "ancestor" });
    assert.equal(hint.type, "submit");
    assert.equal(evaluateClickTarget(hint, "https://jobs.example").allow, false, text);
  }
});

test("an invalid button type and a form= owner outside the form are still submits", () => {
  const invalid = readHint({ typeAttribute: "bogus", text: "完成", formOwner: "ancestor" });
  assert.equal(evaluateClickTarget(invalid, "https://jobs.example").allow, false);
  const detached = readHint({ text: "确认", formOwner: "form-attribute" });
  assert.equal(detached.inForm, true);
  assert.equal(evaluateClickTarget(detached, "https://jobs.example").allow, false);
});

test("hints with a raw missing or invalid type inside a form are refused", () => {
  const base: ClickTargetHint = {
    tagName: "BUTTON", type: null, role: null, ariaLabel: "", text: "确定", value: "",
    name: "", id: "", testId: "", title: "", href: "", className: "", download: false, inForm: true,
  };
  assert.equal(evaluateClickTarget(base).allow, false);
  assert.equal(evaluateClickTarget({ ...base, type: "bogus" }).allow, false);
});

test("non-submit buttons keep their previous click behaviour", () => {
  const plain = readHint({ text: "展开", formOwner: "none" });
  assert.equal(evaluateClickTarget(plain, "https://jobs.example").allow, true);
  assert.equal(isSubmissionTarget(plain), false, "browser_submit is not widened outside forms");
  const typed = readHint({ typeAttribute: "button", normalizedType: "button", text: "确定", formOwner: "ancestor" });
  assert.equal(evaluateClickTarget(typed, "https://jobs.example").allow, true);
  const declared = readHint({ typeAttribute: "submit", text: "展开", formOwner: "none" });
  assert.equal(evaluateClickTarget(declared, "https://jobs.example").allow, false);
});
