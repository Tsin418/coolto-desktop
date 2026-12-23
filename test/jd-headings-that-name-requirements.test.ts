import assert from "node:assert/strict";
import test from "node:test";

import { readJobPage } from "../src/jd/page/read-job-page.js";
import { markedHeadingKind } from "../src/jd/posting-marked-heading.js";
import { splitRequirementLines } from "../src/jd/requirement-lines.js";

// A heading that names what is asked of the reader keeps the list below it, even when it also speaks of
// the team, a process or an application. A requirement set in bold is still a requirement.

const LINK = "https://careers.fieldmoss.io/jobs/data-engineer";
const read = (body: string) => readJobPage(LINK, {
  lookup: async () => [{ address: "93.184.216.34" }],
  fetch: async () => new Response(body, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } }),
});
const list = (...items: string[]) => `<ul>${items.map((item) => `<li>${item}</li>`).join("")}</ul>`;

test("headings that name requirements are not taken for company or benefits", () => {
  for (const heading of ["What you'll bring to our team", "About the candidate", "Data processing experience",
    "Experience building web applications", "You should apply if you", "关于你", "团队协作能力", "流程优化经验"]) {
    assert.notEqual(markedHeadingKind(heading), "other", heading);
  }
  // "About you" is read as intended; its Chinese twin is not.
  assert.equal(markedHeadingKind("About you"), "required");
  assert.equal(markedHeadingKind("关于你"), "required");
});

test("an English page keeps the qualifications under \"What you'll bring to our team\"", async () => {
  const page = await read(`<title>Data Engineer - Acme</title><h1>Data Engineer</h1>
    <p>Acme builds tools for growers and their very long supply chains across the whole of Europe and beyond.</p>
    <h2>What you'll do</h2>${list("Own the pipeline", "Model the data")}
    <h2>What you'll bring to our team</h2>${list("5+ years of SQL", "Python")}
    <h2>Data processing experience</h2>${list("Spark")}<h2>Benefits</h2>${list("Lunch")}`);
  assert.deepEqual(page.required, ["Own the pipeline", "Model the data", "5+ years of SQL", "Python", "Spark"]);
});

test("a Chinese page under 关于岗位 / 关于你 is a job", async () => {
  const page = await read(`<title>产品经理 - 青橙数科</title><h1>产品经理</h1>
    <h2>关于岗位</h2>${list("负责支付产品规划", "推动跨团队项目落地")}
    <h2>关于你</h2>${list("本科及以上学历", "3年以上产品经验")}<h2>我们提供</h2>${list("六险一金")}`);
  assert.deepEqual(page.required, ["负责支付产品规划", "推动跨团队项目落地", "本科及以上学历", "3年以上产品经验"]);
});

// The same lines without the mark of a heading are all kept: the mark is what loses them.
test("a requirement set in bold is still a requirement", () => {
  const plain = "Requirements\nBachelor's degree in Computer Science\n5+ years of experience with SQL\nFluent German (C1)\nPython";
  const marked = "## Requirements\n## Bachelor's degree in Computer Science\n5+ years of experience with SQL\n## Fluent German (C1)\nPython";
  assert.deepEqual(splitRequirementLines(marked).required, splitRequirementLines(plain).required);
});
