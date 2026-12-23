import assert from "node:assert/strict";
import test from "node:test";

import { educationFields } from "../src/resume/education-fields.js";
import type { ResumeSectionItem } from "../src/resume/types.js";

const fields = (title: string, organization: string | null, role: string | null) => {
  const { school, degree, major } = educationFields({ title, organization, role } as ResumeSectionItem);
  return [school, degree, major];
};

// "Marketing" contains "Ma" and "Information Systems" contains "ms": the major was taken for the
// degree, and the real degree ("Bachelor of Science", "Ph.D.") never reached the page.
test("a major that contains the letters of a degree does not replace the degree", () => {
  assert.deepEqual(fields("Marketing", "Redwood State University", "Bachelor of Science"),
    ["Redwood State University", "Bachelor of Science", "Marketing"]);
  assert.deepEqual(fields("Applied Mathematics", "University of Eastmere", "Ph.D."),
    ["University of Eastmere", "Ph.D.", "Applied Mathematics"]);
  assert.deepEqual(fields("Information Systems", "Redwood State University", "B.S."),
    ["Redwood State University", "B.S.", "Information Systems"]);
  assert.deepEqual(fields("Human Resource Management", "Redwood State University", null),
    ["Redwood State University", "", "Human Resource Management"]);
});

test("a degree outside the known list is printed as the user wrote it", () => {
  assert.deepEqual(fields("Eastmere College", "Graphic Design", "BFA"), ["Eastmere College", "BFA", "Graphic Design"]);
  assert.deepEqual(fields("长沙卫生职业学院", "护理", "大专"), ["长沙卫生职业学院", "大专", "护理"]);
  assert.deepEqual(fields("成都七中", null, "高中"), ["成都七中", "高中", ""]);
  assert.deepEqual(fields("岭南科技大学", "电子商务", "预科"), ["岭南科技大学", "预科", "电子商务"]);
});

test("degree and major are told apart in Chinese and English", () => {
  assert.deepEqual(fields("统计学", "成都信息工程大学", "本科"), ["成都信息工程大学", "本科", "统计学"]);
  assert.deepEqual(fields("酒店管理大专", "钱塘旅游职业技术学院", null), ["钱塘旅游职业技术学院", "大专", "酒店管理"]);
  assert.deepEqual(fields("江东大学", "管理学院", "会计学硕士"), ["江东大学", "硕士", "管理学院 · 会计学"]);
  assert.deepEqual(fields("会计学双学士", "江东大学", null), ["江东大学", "双学士", "会计学"]);
  assert.deepEqual(fields("Bachelor of Science in Urban Planning", "X University", null),
    ["X University", "Bachelor of Science", "Urban Planning"]);
  assert.deepEqual(fields("MSc of Finance", "X University", null), ["X University", "MSc", "Finance"]);
  assert.deepEqual(fields("MBA", "X Business School", null), ["X Business School", "MBA", ""]);
});
