import assert from "node:assert/strict";
import test from "node:test";

import { originalResumeText } from "../src/desktop/main/delivery-resume-files/original-resume-text.js";

const source = (filename: string, type: string, content: Buffer) => ({
  get: async () => ({ id: "f", originalFilename: filename, type, sizeBytes: content.length }) as never,
  content: async () => content,
});

test("a file that cannot be read gives nothing instead of an error", async () => {
  assert.equal(await originalResumeText(source("a.pdf", "pdf", Buffer.from("not a pdf")), { fileId: "f" }), undefined);
  assert.equal(await originalResumeText(source("a.docx", "docx", Buffer.from("not a zip")), { fileId: "f" }), undefined);
});

test("contact details and ID numbers are left out, years and periods stay", async () => {
  const words = "张三 13812345678 zhang.san@example.com +44 20 7946 0958 身份证 31010119900101123X\n2019-09 - 2023-06 处理 1200000000 条数据";
  const text = await originalResumeText(source("a.md", "markdown", Buffer.from(words)), { fileId: "f" });
  assert.doesNotMatch(text!, /13812345678|example\.com|7946|31010119900101123X/u);
  assert.match(text!, /2019-09 - 2023-06 处理 1200000000 条数据/u);
});
