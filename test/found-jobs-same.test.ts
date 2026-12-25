import assert from "node:assert/strict";
import test from "node:test";

import { foldSameJobs, withSameJobs } from "../src/desktop/renderer/src/find-jobs/same-jobs.js";

const job = (id: string, more: Record<string, unknown> = {}) =>
  ({ id, company: "掌上先机", title: "后端开发", location: "北京", pay: "8–12K", jdId: null, applied: false, ...more }) as never;

test("postings alike in company, title, city and pay are shown once, the saved one first", () => {
  const jobs = [job("a"), job("b", { jdId: "jd" }), job("c", { pay: "9–12K" }), job("d", { company: "" }), job("e", { company: "" })];
  assert.deepEqual(foldSameJobs(jobs).map(({ job: shown, others }) => [shown.id, others.map(({ id }) => id)]),
    [["b", ["a"]], ["c", []], ["d", []], ["e", []]]);
});

test("putting one away puts away those that read alike", () => {
  const listed = [job("a"), job("b"), job("c", { location: "上海" })];
  assert.deepEqual(withSameJobs([listed[0]!], listed).map(({ id }) => id), ["a", "b"]);
});
