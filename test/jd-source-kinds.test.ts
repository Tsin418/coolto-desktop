// A job taken in from a search, a paste or a link was listed as typed in by hand.
import assert from "node:assert/strict";
import test from "node:test";

import { newApplicationJob } from "../src/desktop/main/application-library/application-new-job.js";
import { parseJdForm } from "../src/desktop/main/jd-library/jd-ipc-validation.js";
import { mappedJdSourceKind } from "../src/desktop/main/jd-library/jd-source-mapping.js";

// Renderer module; the variable keeps it out of the Node program of the type check.
const labels = "../src/desktop/renderer/src/job-assets/jd-source-label.js";
const { jdSourceLabel } = (await import(labels)) as { jdSourceLabel(kind: string, url?: string | null): string };

test("each way of taking a job in has its own name, and old records keep theirs", () => {
  assert.deepEqual(["search", "sheet", "pasted", "browser", "imported", "manual"].map((kind) => jdSourceLabel(mappedJdSourceKind(kind), "https://a.example")),
    ["搜索", "表格导入", "粘贴内容", "浏览器页面", "网页链接", "手动录入"]);
});

test("the form may say that its text was pasted or read from a link, nothing else", () => {
  const form = { title: "t", rawText: "r", company: null, location: null, sourceUrl: null, required: [], preferred: [] };
  assert.equal(parseJdForm({ ...form, sourceKind: "pasted" }).sourceKind, "pasted");
  assert.equal(parseJdForm({ ...form, sourceKind: "imported" }).sourceKind, "imported");
  assert.equal(parseJdForm({ ...form, sourceKind: "search" }).sourceKind, undefined);
});

test("a job that comes with a table row says so", () => {
  const facts = { companyName: "云帆", roleName: "前端" };
  assert.equal(newApplicationJob(facts).input.sourceKind, "manual");
  assert.equal(newApplicationJob({ ...facts, history: { status: "applied" } as never }).input.sourceKind, "sheet");
});
