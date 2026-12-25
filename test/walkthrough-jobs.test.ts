import assert from "node:assert/strict";
import test from "node:test";

import { findDuplicateJd } from "../src/jd/duplicates.js";
import { readJdTextHints, splitRequirementLines } from "../src/jd/requirement-lines.js";

const pasted = (ending: string) => ["后端开发工程师", "广州 · 校招 · 全职", "岗位职责", "- 负责核心业务系统的服务端设计与开发；", "- 参与系统性能优化与稳定性建设。",
  "任职要求", "- 2027 届本科及以上学历；", "- 熟悉 Java 或 Go，了解 MySQL。", ending].join("\n");

test("the last day to apply is no requirement, so the page of a pasted job is known again", () => {
  assert.equal(splitRequirementLines(pasted("网申截止：2027年1月14日")).required.length, 4);
  const saved = { id: "a", title: "后端开发工程师", company: "长风物流", rawText: pasted("网申截止：2027年1月14日"), sourceUrl: null };
  const page = { title: "后端开发工程师", company: "长风物流", rawText: pasted("申请职位"), sourceUrl: "https://jobs.example/job/4" };
  assert.equal(findDuplicateJd(page, [saved])?.reason, "same_text");
});

const block = (company: string, title: string) => [`公司：${company}`, `岗位名称：${title}`, "岗位职责", `- 负责${company}的产品规划与落地；`,
  "任职要求", "- 本科及以上学历；", "- 有两年以上产品经验。", ""].join("\n");

test("a company beside the title is read when the posting speaks of it", () => {
  const text = ["Product Manager - Monzo", "London", "About the role", "Monzo is a bank that lives on your phone.", "Requirements", "- 3 years of product work"].join("\n");
  assert.deepEqual([readJdTextHints(text).title, readJdTextHints(text).company], ["Product Manager", "Monzo"]);
  const team = ["Product Manager - Payments", "London", "Requirements", "- 3 years of Payments work"].join("\n");
  assert.equal(readJdTextHints(team).company, undefined);
});
