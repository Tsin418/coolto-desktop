import assert from "node:assert/strict";
import test from "node:test";

import { resumePdfFilename } from "../src/resume/export/filename.js";

const LONE_SURROGATE =
  /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u;

test("an emoji at the 120-character boundary is kept whole, never split", () => {
  const name = resumePdfFilename(`${"a".repeat(119)}😀b`);
  assert.doesNotMatch(name, LONE_SURROGATE);
  assert.equal(name, `${"a".repeat(119)}😀.pdf`);
});

test("the 120 limit counts characters, so emoji titles are cut on whole emoji", () => {
  const name = resumePdfFilename(`简历${"😀".repeat(130)}`);
  assert.doesNotMatch(name, LONE_SURROGATE);
  assert.doesNotMatch(name, /�/u);
  assert.ok(Buffer.byteLength(name, "utf8") <= 204, `${Buffer.byteLength(name)} bytes`);
  assert.match(name, /^简历(?:😀)+\.pdf$/u);
});

test("odd-length surrogate runs at the cut stay well formed", () => {
  for (let prefix = 110; prefix <= 121; prefix += 1) {
    const name = resumePdfFilename(`${"x".repeat(prefix)}${"🎉".repeat(10)}`);
    assert.doesNotMatch(name, LONE_SURROGATE, `prefix ${prefix}: ${JSON.stringify(name)}`);
  }
});
