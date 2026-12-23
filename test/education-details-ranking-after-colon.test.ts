import assert from "node:assert/strict";
import { test } from "node:test";
import { projectEducationRawText } from "../src/resume/education-details.js";
// A colon after 排名 keeps both the ranking and what it is ranked within.
test("control without the colon", () => assert.equal(projectEducationRawText("GPA：3.8/4.0，专业排名 5/112", "zh-CN"), "GPA 3.8/4.0（专业排名 5/112）"));
test("专业排名：5/112", () => assert.equal(projectEducationRawText("GPA：3.8/4.0，专业排名：5/112", "zh-CN"), "GPA 3.8/4.0（专业排名 5/112）"));
test("排名：前 5%", () => assert.equal(projectEducationRawText("专业排名：前 5%", "zh-CN"), "专业前 5%"));
