import { strict as assert } from "node:assert";
import { test } from "node:test";

import {
  extractEducationDetails,
  presentEducationSupplement,
  projectEducationRawText,
} from "../src/resume/education-details.js";

/** Mirrors the renderer: raw_text is re-extracted before it is presented. */
function rendered(rawText: string | null, language: string): string {
  return presentEducationSupplement(extractEducationDetails(rawText), language)
    .performance;
}

test("overall GPA is preferred over a major GPA mentioned first", () => {
  const text = "专业绩点 3.9/4.0，总绩点 3.5/4.0";
  assert.equal(extractEducationDetails(text).gpa, "3.5/4.0");
  assert.equal(projectEducationRawText(text, "zh-CN"), "GPA 3.5/4.0");
  assert.equal(
    projectEducationRawText("Major GPA 3.9/4.0; Cumulative GPA 3.6/4.0", "en-US"),
    "GPA 3.6/4.0",
  );
  assert.equal(
    projectEducationRawText("GPA 3.6/4.0，专业 GPA 3.9/4.0", "zh-CN"),
    "GPA 3.6/4.0",
  );
});

test("a major-only GPA keeps its qualifier through projection and rendering", () => {
  const zh = projectEducationRawText("专业绩点 3.9/4.0", "zh-CN");
  assert.equal(zh, "专业 GPA 3.9/4.0");
  assert.equal(rendered(zh, "zh-CN"), "专业 GPA 3.9/4.0");
  const en = projectEducationRawText("Major GPA: 3.9/4.0", "en-US");
  assert.equal(en, "Major GPA 3.9/4.0");
  assert.equal(rendered(en, "en-US"), "Major GPA 3.9/4.0");
});

test("'提前 20% 完成' is not a class ranking", () => {
  assert.equal(
    projectEducationRawText("GPA 3.6/4.0，提前 20% 完成毕业论文", "zh-CN"),
    "GPA 3.6/4.0",
  );
  assert.equal(extractEducationDetails("目前 30% 课程已修完").ranking, "");
});

test("explicit rankings are still extracted and survive re-rendering", () => {
  const cases: [string, string][] = [
    ["绩点：3.8/4.0，专业排名前10%", "GPA 3.8/4.0（专业前 10%）"],
    ["年级前 5%", "年级前 5%"],
    ["成绩排名前 15%", "前 15%"],
    ["位列前 3%", "前 3%"],
    ["GPA 3.7（前 10%）", "GPA 3.7（前 10%）"],
  ];
  for (const [source, expected] of cases) {
    const raw = projectEducationRawText(source, "zh-CN");
    assert.equal(raw, expected, source);
    assert.equal(rendered(raw, "zh-CN"), expected, `re-render ${source}`);
  }
});
