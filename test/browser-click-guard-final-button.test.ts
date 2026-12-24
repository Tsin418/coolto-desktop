import assert from "node:assert/strict";
import test from "node:test";

import { evaluateClickTarget, isSubmissionTarget, type ClickTargetHint } from "../src/desktop/main/browser/browser-click-guards.js";

const hint = (text: string, change: Partial<ClickTargetHint> = {}): ClickTargetHint => ({
  tagName: "BUTTON", type: "button", typeAttribute: "button", role: null, ariaLabel: "", text, value: "", name: "", id: "",
  testId: "", title: "", href: "", className: "", download: false, inForm: false, ...change,
});

test("a last step that never says submit is left to the user", () => {
  for (const text of ["Finish application", "Complete", "Finalize", "Confirm and continue", "Register now", "完成", "我要报名", "确认无误"]) {
    assert.equal(evaluateClickTarget(hint(text)).allow, false, text);
    assert.equal(isSubmissionTarget(hint(text)), true, `${text}: after the user's approval it is the button to press`);
  }
});

test("steps inside a form and answers that contain such words stay usable", () => {
  for (const text of ["Next", "Save and Continue", "Add experience", "确定", "下一步", "展开", "未完成的项目"]) {
    assert.equal(evaluateClickTarget(hint(text, { steps: ["第 1 步，共 3 步"] })).allow, true, text);
  }
  for (const role of ["option", "radio"]) {
    assert.equal(evaluateClickTarget(hint("已经完成学业", { tagName: "DIV", type: null, typeAttribute: null, role })).allow, true);
  }
  assert.equal(evaluateClickTarget(hint("Open menu", { id: "complete-profile", name: "finish" })).allow, true, "technical names do not count");
});
