import assert from "node:assert/strict";
import test from "node:test";

import { resumePdfFilename } from "../src/resume/export/filename.js";

test("long CJK resume titles stay within the 255-byte macOS name limit", () => {
  const name = resumePdfFilename(`${"高级产品经理".repeat(20)}简历`);
  assert.ok(Buffer.byteLength(name, "utf8") <= 204, `${Buffer.byteLength(name)} bytes`);
  assert.match(name, /^高级产品经理.*\.pdf$/u);
  // Whole characters only: no replacement characters from a split code point.
  assert.doesNotMatch(name, /�/u);
});

test("the file carries the applicant's name once, before the job", () => {
  assert.equal(resumePdfFilename("后端开发工程师", " 张三 "), "张三-后端开发工程师.pdf");
  assert.equal(resumePdfFilename("张三 - 后端工程师", "张三"), "张三 - 后端工程师.pdf");
  assert.equal(resumePdfFilename("后端开发工程师", null), "后端开发工程师.pdf");
  assert.equal(resumePdfFilename("产品经理", "王/小\n明"), "王-小-明-产品经理.pdf");
});

test("short and ASCII titles are unchanged by the byte cap", () => {
  assert.equal(resumePdfFilename("张三 - 后端工程师"), "张三 - 后端工程师.pdf");
  assert.equal(resumePdfFilename("a".repeat(150)), `${"a".repeat(120)}.pdf`);
  assert.equal(resumePdfFilename("😀".repeat(60)).endsWith(".pdf"), true);
  assert.ok(Buffer.byteLength(resumePdfFilename("😀".repeat(60)), "utf8") <= 204);
});
