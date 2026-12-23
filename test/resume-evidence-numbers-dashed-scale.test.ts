import assert from "node:assert/strict";
import { test } from "node:test";
import { unsupportedNumericClaims } from "../src/resume/evidence-dates.js";
// A range before "million" reads the same with a hyphen, an en dash or a repeated currency sign.
for (const [bullet, source] of [
  ["Reached 3-5 million users", "Reached 3–5 million users"], ["Reached 3–5 million users", "Reached 3-5 million users"],
  ["Raised $3-5 million", "Raised $3-$5 million"],
] as const) test(`${bullet} <= ${source}`, () => {
  assert.deepEqual(unsupportedNumericClaims(bullet, source), []);
});
test("an altered end of a range stays refused", () => {
  assert.notDeepEqual(unsupportedNumericClaims("Reached 3-9 million users", "Reached 3–5 million users"), []);
  assert.notDeepEqual(unsupportedNumericClaims("Reached 3-5 million users", "Reached 3 to 5 users"), []);
});
