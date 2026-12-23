import assert from "node:assert/strict";
import { test } from "node:test";
import { unsupportedNumericClaims } from "../src/resume/evidence-dates.js";
// The year of a source date, and the month of a day, count however the source writes the date.
for (const [bullet, source] of [
  ["2021 年上线推荐系统", "2021.03 上线推荐系统"], ["Launched the system in 2021", "2021.03-2022.05 负责系统上线"],
  ["2021.05 上线", "2021年5月12日上线"], ["2021年5月上线", "2021.05.12 上线"],
] as const) test(`${bullet} <= ${source}`, () => {
  assert.deepEqual(unsupportedNumericClaims(bullet, source), []);
});
test("control: the dashed spelling is accepted", () =>
  assert.deepEqual(unsupportedNumericClaims("2021 年上线推荐系统", "2021-03 上线推荐系统"), []));
test("a date more precise than the source, or another month, stays refused", () => {
  for (const [bullet, source] of [
    ["2021年5月上线", "2021.03 上线，团队 5 人"], ["2021年5月12日上线", "2021.05 上线"],
    ["2021年6月上线", "2021.05.12 上线"], ["2020 年上线", "2021.03 上线"],
  ] as const) assert.notDeepEqual(unsupportedNumericClaims(bullet, source), [], `${bullet} <= ${source}`);
});
