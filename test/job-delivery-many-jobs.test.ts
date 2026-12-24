import assert from "node:assert/strict";
import test from "node:test";

import { jobDelivery } from "../src/job-assets/job-delivery.js";

test("hundreds of saved jobs are read once, not again with every list", () => {
  const jobs = Array.from({ length: 900 }, (_, index) => ({
    rawText: `岗位 ${index}\n薪资 20k-30k\n简历发送至 hr${index}@example.com`, createdAt: "2026-12-01T00:00:00.000Z",
  }));
  const first = jobs.map(jobDelivery);
  const normalize = String.prototype.normalize;
  let reads = 0;
  String.prototype.normalize = function (...args) { reads += 1; return normalize.apply(this, args as never); };
  try {
    assert.deepEqual(jobs.map(jobDelivery), first);
  } finally {
    String.prototype.normalize = normalize;
  }
  assert.equal(reads, 0);
});
