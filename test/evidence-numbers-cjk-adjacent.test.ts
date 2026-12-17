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

function assertRejected(sourceQuote: string, bulletText: string): void {
  assert.throws(
    () => validateNumbers(binding(sourceQuote, bulletText)),
    (error: unknown) =>
      (error as { code?: string }).code === "unsupported_numeric_claim",
    `"${bulletText}" must be rejected against "${sourceQuote}"`,
  );
}

test("extractEvidenceNumbers: arabic numbers glued to Han are extracted", () => {
  assert.deepEqual(extractEvidenceNumbers("营收提升50%"), ["50"]);
  assert.deepEqual(extractEvidenceNumbers("12个月"), ["12"]);
  assert.deepEqual(extractEvidenceNumbers("第18届"), ["18"]);
  assert.deepEqual(extractEvidenceNumbers("服务3家客户"), ["3"]);
});

test("extractEvidenceNumbers: 万/亿 units survive a following Han character", () => {
  assert.deepEqual(extractEvidenceNumbers("约 1.2 亿元"), ["120000000"]);
  assert.deepEqual(extractEvidenceNumbers("1.2 万元"), ["12000"]);
  assert.deepEqual(extractEvidenceNumbers("10万用户"), ["100000"]);
  assert.deepEqual(extractEvidenceNumbers("3百万用户"), ["3000000"]);
  // 万亿 is not folded into 万: the existing "1.44 万亿" contract is kept.
  assert.deepEqual(extractEvidenceNumbers("1.44 万亿美元"), ["1.44"]);
});

test("extractEvidenceNumbers: common unit suffixes keep the full number", () => {
  assert.deepEqual(extractEvidenceNumbers("from 3.2s to 1.8s"), ["3.2", "1.8"]);
  assert.deepEqual(extractEvidenceNumbers("throughput 2x"), ["2"]);
  assert.deepEqual(extractEvidenceNumbers("p99 100ms"), ["100"]);
  assert.deepEqual(extractEvidenceNumbers("5min / 24h / 2GB / 3TB"), [
    "5", "24", "2", "3",
  ]);
  assert.deepEqual(extractEvidenceNumbers("7x24h on-call"), ["7", "24"]);
});

test("extractEvidenceNumbers: identifiers glued to Latin letters stay ignored", () => {
  assert.deepEqual(extractEvidenceNumbers("H5 页面与 B2B 平台"), []);
  assert.deepEqual(extractEvidenceNumbers("v1.2 release"), []);
  assert.deepEqual(extractEvidenceNumbers("36Kr"), []);
  assert.deepEqual(extractEvidenceNumbers("1.5abc"), []);
});

test("extractEvidenceNumbers: full-width digits and percent are normalized", () => {
  assert.deepEqual(extractEvidenceNumbers("提升 １０％ 效率"), ["10"]);
  assert.deepEqual(extractEvidenceNumbers("营收１２０万元"), ["1200000"]);
  // NFKC turns "，" into ",": a Chinese list must not merge into one number.
  assert.deepEqual(extractEvidenceNumbers("分别为 3，5 人"), ["3", "5"]);
  // Circled list markers are layout, not numeric claims.
  assert.deepEqual(extractEvidenceNumbers("①负责调研 ②撰写报告"), []);
});

test("validateNumbers: rejects a changed number glued to Han characters", () => {
  assertRejected("负责增长项目，营收提升10%。", "主导增长项目，营收提升50%");
  assertRejected("历时6个月完成迁移", "历时12个月完成迁移");
});

test("validateNumbers: rejects a changed 万/亿 unit", () => {
  assertRejected("项目营收 1.2 万元。", "项目营收 1.2 亿元");
  assertRejected("服务 10 名用户。", "服务 10 万用户");
});

test("validateNumbers: rejects changed numbers carrying unit suffixes", () => {
  assertRejected(
    "Cut API latency from 3.2s to 1.8s.",
    "Cut API latency from 3.9s to 1.1s",
  );
  assertRejected("Improved build throughput 2x.", "Improved build throughput 10x");
  assertRejected("p99 latency 100ms", "p99 latency 40ms");
});

test("validateNumbers: rejects a changed full-width number", () => {
  assertRejected("效率提升１０％", "效率提升３０％");
});

test("validateNumbers: faithful glued numbers still verify", () => {
  assert.doesNotThrow(() =>
    validateNumbers(binding("营收提升10%，服务3家客户", "服务 3 家客户，营收提升 10%")),
  );
  assert.doesNotThrow(() =>
    validateNumbers(binding("Cut latency from 3.2s to 1.8s", "延迟从 3.2 秒降至 1.8 秒")),
  );
});
