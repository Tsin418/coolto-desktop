import assert from "node:assert/strict";
import test from "node:test";

import { buildInterviewQuestionsInstruction } from "../src/job-assets/job-action-instruction.js";

test("interview prep for same-titled roles at two companies asks for different things", () => {
  const byteDance = buildInterviewQuestionsInstruction("前端工程师", "字节跳动");
  const tencent = buildInterviewQuestionsInstruction("前端工程师", "腾讯");
  assert.equal(byteDance, "请根据我的经历和「字节跳动」的岗位「前端工程师」，帮我准备面试问题与作答要点。");
  assert.notEqual(byteDance, tencent);
});

test("interview prep without a known company keeps the plain wording", () => {
  const plain = "请根据我的经历和岗位「前端工程师」，帮我准备面试问题与作答要点。";
  for (const company of [undefined, null, "", "  "]) {
    assert.equal(buildInterviewQuestionsInstruction("前端工程师", company), plain);
  }
});
