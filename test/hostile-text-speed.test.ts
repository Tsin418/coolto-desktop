import assert from "node:assert/strict";
import test from "node:test";

import { plainPageTitle } from "../src/browser/plain-page-title.js";
import { readJdTextHints } from "../src/jd/posting-identity.js";
import { withoutBullet } from "../src/jd/posting-lines.js";

// Both readers run on text that a web page chooses, in the process that draws the app.
test("a page cannot freeze the app with a long title or a long row of commas", () => {
  const started = performance.now();
  plainPageTitle("薪资".repeat(25_000));
  readJdTextHints(`${"，".repeat(50_000)}!x`);
  // They took 40 and 5 seconds.
  assert.ok(performance.now() - started < 2_500);
  assert.equal(plainPageTitle("前端 evil.test"), "前端 evil test");
  assert.equal(withoutBullet("- 熟悉 TypeScript，；"), "熟悉 TypeScript");
});
