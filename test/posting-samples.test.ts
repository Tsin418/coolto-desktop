import assert from "node:assert/strict";
import test from "node:test";

import { SAMPLES } from "./support/posting-samples.js";
import { REVIEW_SAMPLES } from "./support/posting-samples-review.js";
import { readPosting } from "./support/read-postings.js";

for (const sample of SAMPLES) {
  test(`pasted: ${sample.name}`, () => { assert.deepEqual(readPosting(sample.text), sample.jobs); });
}

for (const { name, text, jobs } of REVIEW_SAMPLES) {
  test(`reviewed: ${name}`, () => {
    assert.deepEqual(readPosting(text).map((job) => [job.title, job.company, job.location, job.pay, job.link]), jobs);
  });
}
