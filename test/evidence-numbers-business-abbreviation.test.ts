import assert from "node:assert/strict";
import test from "node:test";

import { extractEvidenceNumbers } from "../src/resume/evidence-numbers.js";

test("2B meaning 'to business' is not two billion", () => {
  for (const value of [
    "负责2B业务增长", "2B 产品经理", "２Ｂ端客户运营", "主导 2B/2C 双线运营", "2C、2B业务",
    "2B和2C场景", "2b SaaS 销售", "2B销售团队", "面向 2B 客户的解决方案",
  ]) assert.deepEqual(extractEvidenceNumbers(value), [], value);
  assert.deepEqual(extractEvidenceNumbers("2B业务收入增长 30%"), ["30"]);
});

test("2B as an amount stays a claim the evidence must support", () => {
  const billion = "2000000000";
  for (const value of [
    "$2B 营收", "营收达到 2B", "2B 美元", "2B users", "用户规模2B", "2B销售额", "$2B业务", "处理 2B+ 条日志",
    "2B requests", "12B业务",
  ]) assert.deepEqual(extractEvidenceNumbers(value), [value.startsWith("12") ? "12000000000" : billion], value);
});
