import assert from "node:assert/strict";
import test from "node:test";

import { findDuplicateJd } from "../src/jd/duplicates.js";
import { dutyLines, readJdTextHints, splitRequirementLines } from "../src/jd/requirement-lines.js";

test("a Chinese posting is split at its own headings, word for word", () => {
  const text = `公司：蓝鲸科技
职位：后端开发工程师
工作地点：深圳南山

【岗位职责】
1、负责订单系统的设计与开发；
2、参与线上故障处理。
任职要求：
1. 本科及以上学历，3 年以上 Go 经验
2. 熟悉 MySQL、Redis；
3. 有高并发经验者优先
加分项：
- 开源项目维护者
福利待遇：
- 六险一金`;
  assert.deepEqual(splitRequirementLines(text), {
    required: ["负责订单系统的设计与开发", "参与线上故障处理。", "本科及以上学历，3 年以上 Go 经验", "熟悉 MySQL、Redis"],
    preferred: ["有高并发经验者优先", "开源项目维护者"],
  });
  assert.deepEqual(readJdTextHints(text), { title: "后端开发工程师", company: "蓝鲸科技", location: "深圳南山" });
});

test("an English posting works the same way", () => {
  const text = `Position: Senior Backend Engineer
Company: Example Ltd
Location: Hong Kong
https://jobs.example.test/42?utm_source=x

What you'll do
• Own the billing service
• Mentor two engineers
Requirements:
- 5+ years of Go or Java
- Experience with Kubernetes is a plus
Nice to have
- Rust
About us
- We are 200 people`;
  assert.deepEqual(splitRequirementLines(text), {
    required: ["Own the billing service", "Mentor two engineers", "5+ years of Go or Java"],
    preferred: ["Experience with Kubernetes is a plus", "Rust"],
  });
  const hints = readJdTextHints(text);
  assert.equal(hints.title, "Senior Backend Engineer");
  assert.equal(hints.sourceUrl, "https://jobs.example.test/42?utm_source=x");
});

test("duties are told apart from what the posting asks for, unless one heading holds both", () => {
  assert.deepEqual([...dutyLines("岗位职责：\n- 设计订单系统\n- 处理故障\n任职要求：\n- 3 年 Go 经验")], ["设计订单系统", "处理故障"]);
  assert.deepEqual([...dutyLines("What you'll do\n- Own the billing service\nRequirements\n- Go")], ["Own the billing service"]);
  assert.deepEqual([...dutyLines("岗位职责及要求：\n- 设计订单系统\n- 3 年 Go 经验")], []);
  assert.deepEqual([...dutyLines("招前端，15k，深圳")], []);
});

test("a list inside one paragraph is taken apart, decimals and versions are not", () => {
  const { required } = splitRequirementLines("任职要求：1、熟悉 Java 1.8 及 Spring Boot 2.7；2、GPA 3.5 以上；3、英语流利");
  assert.deepEqual(required, ["熟悉 Java 1.8 及 Spring Boot 2.7", "GPA 3.5 以上", "英语流利"]);
});

test("a posting with almost nothing in it yields nothing, not guesses", () => {
  assert.deepEqual(splitRequirementLines("招前端，15k，深圳"), { required: [], preferred: [] });
  assert.deepEqual(readJdTextHints("招前端，15k，深圳"), { title: "前端", location: "深圳" });
  assert.deepEqual(readJdTextHints("在吗，有个机会聊聊"), {});
  assert.deepEqual(splitRequirementLines("- 会 Vue\n- 会 TypeScript").required, ["会 Vue", "会 TypeScript"]);
});

test("a very long posting stays within the limits and is quick", () => {
  const text = `任职要求：\n${Array.from({ length: 4000 }, (_value, index) => `${index % 99 + 1}. 第 ${index} 条要求 ${"长".repeat(600)}`).join("\n")}`;
  const started = Date.now();
  const { required } = splitRequirementLines(text);
  assert.equal(required.length, 50);
  assert.ok(required.every((line) => line.length <= 500));
  assert.ok(Date.now() - started < 2000);
});

test("a repeated job is recognised by text, by link without tracking marks, or by company and title", () => {
  const saved = [{ id: "a", title: "后端工程师", company: "蓝鲸科技", rawText: "任职要求：\n熟悉 Go", sourceUrl: "https://jobs.example.test/42?utm_source=a" }];
  const other = { title: "x", company: null, rawText: "别的文字", sourceUrl: null };
  assert.equal(findDuplicateJd({ ...other, rawText: " 任职要求：熟悉  go " }, saved)?.reason, "same_text");
  assert.equal(findDuplicateJd({ ...other, sourceUrl: "https://jobs.example.test/42/?utm_source=b" }, saved)?.reason, "same_url");
  assert.equal(findDuplicateJd({ ...other, title: "后端工程师", company: "蓝鲸科技 " }, saved)?.reason, "same_title_company");
  assert.equal(findDuplicateJd({ ...other, title: "后端工程师" }, saved), null, "the title alone is not enough");
  assert.equal(findDuplicateJd({ ...other, rawText: saved[0]!.rawText }, saved, "a"), null, "a job never repeats itself");
});

test("the numbered line that names the job is not one of its requirements", () => {
  for (const [text, required] of [
    ["2、北京 iOS开发 28-40K·14薪 https://jobs.example.com/ios", []],
    ["1. 沧海支付 高级Go工程师 杭州 35-50K\n- 熟悉 MySQL\n- 5 年以上 Go 经验", ["熟悉 MySQL", "5 年以上 Go 经验"]],
    ["公司：青禾科技\n\n- 前端开发工程师 上海 20-30K", []],
    ["1. 测试工程师 上海\n2. 熟悉接口测试", ["熟悉接口测试"]],
    ["- Backend Engineer at Halcyon Maps\n- Three years of Go", ["Three years of Go"]],
    ["1. 熟悉前端开发\n2. 做过产品经理优先", ["熟悉前端开发"]],
  ] as const) assert.deepEqual(splitRequirementLines(text).required, required, text);
});
