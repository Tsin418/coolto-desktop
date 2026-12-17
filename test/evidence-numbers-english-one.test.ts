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

test("extractEvidenceNumbers: standalone English 'one' mirrors the 一 rule", () => {
  assert.deepEqual(extractEvidenceNumbers("One of the core members"), []);
  assert.deepEqual(extractEvidenceNumbers("a one-stop platform"), []);
  assert.deepEqual(extractEvidenceNumbers("核心成员之一"), []);
  // 'one' inside a compound number is still a numeric claim
  assert.deepEqual(extractEvidenceNumbers("twenty-one models"), ["21"]);
  assert.deepEqual(extractEvidenceNumbers("two teams"), ["2"]);
});

test("validateNumbers: 'One of the core members' verifies against 之一", () => {
  assert.doesNotThrow(() =>
    validateNumbers(binding(
      "作为核心成员之一，负责支付系统迁移。",
      "One of the core members driving the payments system migration",
    )),
  );
});

test("validateNumbers: other English number words stay verifiable claims", () => {
  assert.throws(
    () => validateNumbers(binding(
      "作为核心成员之一，负责支付系统迁移。",
      "One of three core members driving the payments migration",
    )),
    (error: unknown) =>
      (error as { code?: string }).code === "unsupported_numeric_claim",
  );
});
