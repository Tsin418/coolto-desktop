import assert from "node:assert/strict";
import test from "node:test";

import type { AgentMessage } from "@earendil-works/pi-agent-core";

import { resumeGenerationWasRequested } from "../src/desktop/main/jd-continuation.js";

function asked(...texts: string[]): boolean {
  return resumeGenerationWasRequested(texts.map((content, index) =>
    ({ role: "user", content, timestamp: index + 1 }) as AgentMessage));
}

for (const text of [
  "保存这个 JD 就行，不用生成简历",
  "帮我存一下这个岗位，先别生成简历",
  "保存 JD，暂时不需要生成简历",
  "保存这个 JD，无需生成简历",
  "保存岗位，没让你生成简历",
  "先存这个岗位，不用帮我写简历了",
  "保存 JD，先别急着给我做简历",
  "保存这个岗位，简历先不用生成",
  "保存这个岗位，简历就不用做了",
  "保存岗位，不要简历",
  "保存就好，不用为这个岗位生成简历",
  "保存就好，不需要你现在就帮我生成产品经理简历",
  "保存这个岗位，生成简历的事以后再说",
  "上次生成的简历很好，再帮我存一下这个岗位",
]) {
  test(`does not start a resume the user declined: ${text}`, () => {
    assert.equal(asked(text), false);
  });
}

for (const text of [
  "保存这个 JD，能不能顺便生成简历？",
  "保存岗位，要不要也帮我生成一份简历？要",
  "不只保存这个 JD，还要生成简历",
  "不用生成通用简历，请为这个岗位生成针对性简历",
  "先保存这个岗位，保存之后再生成简历",
  "不要夸大经历，直接为这个岗位写简历",
  "为这个岗位生成简历，不要写太长的简历",
  "生成简历，简历不要写太长",
  "你怎么没有生成简历？",
  "要不生成一份简历吧",
]) {
  test(`still recognises a real resume request: ${text}`, () => {
    assert.equal(asked(text), true);
  });
}

test("a later refusal overrides an earlier request in the same conversation", () => {
  assert.equal(asked("为这个岗位生成简历", "先保存吧，简历不用生成了"), false);
});
