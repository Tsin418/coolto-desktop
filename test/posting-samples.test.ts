import assert from "node:assert/strict";
import test from "node:test";

import { SAMPLES } from "./support/posting-samples.js";
import { readPosting } from "./support/read-postings.js";

for (const sample of SAMPLES) {
  test(`pasted: ${sample.name}`, () => { assert.deepEqual(readPosting(sample.text), sample.jobs); });
}
