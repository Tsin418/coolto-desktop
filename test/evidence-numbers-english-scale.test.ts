import assert from "node:assert/strict";
import test from "node:test";

import { extractEvidenceNumbers } from "../src/resume/evidence-numbers.js";

const covered = (claim: string, source: string): boolean => {
  const known = new Set(extractEvidenceNumbers(source));
  return extractEvidenceNumbers(claim).every((number) => known.has(number));
};

// An English resume written from Chinese experiences: "86 million" was read as 86 and 1000000, so the
// right translation of "8600 万元" was refused and the whole experience stayed empty.
test("an English amount with million, billion or thousand matches the same Chinese amount", () => {
  assert.ok(covered("processing RMB 86 million in its first quarter", "首季度交易额 8600 万元"));
  assert.ok(covered("managed annual spend of 1.42 billion", "年采购额 14.2 亿元"));
  assert.ok(covered("two million users", "用户 200 万"));
  assert.ok(covered("thirty-five thousand orders", "订单 3.5 万单"));
  assert.ok(covered("1.2M users", "1.2 million users"));
  assert.ok(covered("a 5-million-user platform", "500 万用户的平台"));
  assert.ok(covered("two hundred thousand visits", "访问 20 万次"));
  assert.ok(covered("年营收 410 万美元", "annual revenue of $4.1 million"));
});

test("a wrong scale is still refused, and neither half of the amount counts alone", () => {
  assert.ok(!covered("processing RMB 860 million", "首季度交易额 8600 万元"));
  assert.ok(!covered("processing RMB 86 billion", "首季度交易额 8600 万元"));
  assert.ok(!covered("86 users", "$86 million in sales"));
  assert.ok(!covered("$86 million in sales", "86 orders"));
  assert.ok(!covered("$1.5 million", "1 million and 1.5 percent"));
});

test("numbers without a scale and vague wording are read as before", () => {
  assert.deepEqual(extractEvidenceNumbers("led 3 teams and 12,480 orders, twenty-one sites"), ["3", "12480", "21"]);
  assert.deepEqual(extractEvidenceNumbers("$1.44 trillion"), extractEvidenceNumbers("1.44 万亿美元"));
  assert.deepEqual(extractEvidenceNumbers("million-dollar accounts"), ["1000000"]);
});
