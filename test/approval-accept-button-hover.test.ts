import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// The mouse on 接受并执行 turned its text into the colour of the button: a black bar without a word.
test("the hover colour of the plain card buttons leaves the accept button readable", () => {
  const css = readFileSync("src/desktop/renderer/src/styles/base-approvals.css", "utf8").replace(/\r\n/gu, "\n");
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/gu)]
    .map(([, selector, body]) => ({ selector: selector!.trim(), body: body! }));
  const primary = rules.find(({ selector }) => selector === ".approval-button.primary")!;
  assert.match(primary.body, /background: var\(--text\);\s+color: var\(--bg\);/u);
  for (const { selector, body } of rules) {
    if (!selector.startsWith(".approval-button") || !selector.includes(":hover")) continue;
    if (/(?:^|\s|;)color: var\(--text\)/u.test(body)) assert.match(selector, /:not\(\.primary\)/u, selector);
  }
});
