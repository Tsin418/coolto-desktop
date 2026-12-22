import assert from "node:assert/strict";
import test from "node:test";

import { compareTexts } from "../src/experience/text-comparison.js";

const side = (parts: ReturnType<typeof compareTexts>, which: "earlier" | "current") =>
  parts.filter((part) => part.in === "both" || part.in === which).map((part) => part.text).join("");

test("only the changed sentence is marked", () => {
  assert.deepEqual(compareTexts("负责支付。延迟降到 210ms。带 3 人。", "负责支付。延迟降到 180ms。带 3 人。"), [
    { in: "both", text: "负责支付。" },
    { in: "earlier", text: "延迟降到 210ms。" },
    { in: "current", text: "延迟降到 180ms。" },
    { in: "both", text: "带 3 人。" },
  ]);
});

test("both versions can be read back in full", () => {
  const cases = [
    ["", "新的正文"], ["旧的正文", ""], ["同一段\n", "同一段\n"], ["一\n二\n三", "二\n四\n三\n五"],
    ["Led A. Built B\nShipped C", "Built B\nLed A. Shipped C\n"], ["。。\n\n尾", "\n\n尾。"],
  ] as const;
  for (const [earlier, current] of cases) {
    const parts = compareTexts(earlier, current);
    assert.equal(side(parts, "earlier"), earlier);
    assert.equal(side(parts, "current"), current);
  }
});

test("very long texts are compared without stalling", () => {
  const lines = (prefix: string) => Array.from({ length: 6_000 }, (_value, index) => `${prefix}${index}\n`).join("");
  const started = Date.now();
  const parts = compareTexts(lines("a"), lines("b"));
  assert.ok(Date.now() - started < 1_000);
  assert.deepEqual(parts.map((part) => part.in), ["earlier", "current"]);
});
