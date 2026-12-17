import { strict as assert } from "node:assert";
import { test } from "node:test";

import { extractEvidenceNumbers } from "../src/resume/evidence-numbers.js";
import { validateNumbers } from "../src/resume/excerpt-validation.js";
import type { BulletEvidenceBinding } from "../src/resume/source-types.js";

function binding(sourceQuote: string, bulletText: string): BulletEvidenceBinding {
  return {
    bulletId: "b1",
    sourceExperienceId: "exp-1",
    bulletText,
    excerpts: [{
      experienceId: "exp-1",
      revisionId: "rev-1",
      revisionContentHash: "hash-1",
      sourceStart: 0,
      sourceEnd: sourceQuote.length,
      sourceQuote,
    }],
    matchedRequirementIds: [],
  };
}

test("extractEvidenceNumbers: unit scaling has no floating-point residue", () => {
  assert.deepEqual(extractEvidenceNumbers("4.1M"), ["4100000"]);
  assert.deepEqual(extractEvidenceNumbers("2.2亿"), ["220000000"]);
  assert.deepEqual(extractEvidenceNumbers("1.1K"), ["1100"]);
  assert.deepEqual(extractEvidenceNumbers("0.7万"), ["7000"]);
  assert.deepEqual(extractEvidenceNumbers("4,100,000"), ["4100000"]);
});

test("extractEvidenceNumbers: rounding never merges distinct literal numbers", () => {
  assert.notDeepEqual(
    extractEvidenceNumbers("4.1M"),
    extractEvidenceNumbers("4.2M"),
  );
  assert.deepEqual(extractEvidenceNumbers("13812345678"), ["13812345678"]);
});

test("validateNumbers: faithful unit translations verify", () => {
  assert.doesNotThrow(() =>
    validateNumbers(binding("Grew MAU to 4.1M users.", "月活增长至 410 万+")),
  );
  assert.doesNotThrow(() =>
    validateNumbers(binding("营收 2.2亿元", "Revenue of 220,000,000 RMB")),
  );
});
