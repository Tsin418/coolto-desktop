import assert from "node:assert/strict";
import { test } from "node:test";
import { unsupportedNumericClaims } from "../src/resume/evidence-dates.js";

// A month inside a date needs a source date; the same digits elsewhere do not count.
for (const [bullet, source] of [
  ["2021年5月加入", "2021-03 加入，团队 5 人"],
  ["2021-05 加入", "2021-03 加入，团队 5 人"],
  ["2021/05 加入", "2021.03 加入，团队 5 人"],
  ["2021年5月上线", "2021.03 上线，覆盖 05 个城市"],
  ["Joined May 2021", "2021-03 joined a team of 5"],
  ["Joined in 2021 May", "2021-03 joined a team of 5"],
  ["2021年3月至5月实习", "2021.03 实习，团队 5 人"],
  ["2021年5月加入", "2021 年加入，团队 5 人"],
] as const) test(`refused: ${bullet} <= ${source}`, () => {
  assert.notDeepEqual(unsupportedNumericClaims(bullet, source), []);
});

// The source's own date still vouches for the month, in any spelling.
for (const [bullet, source] of [
  ["2021年5月加入", "2021-05 加入"],
  ["2021年5月加入", "2021/05/12 加入"],
  ["Joined May 2021", "2021.05 加入"],
  ["2021年7月至9月实习", "2021.07-09 实习"],
  ["2021年7月至9月实习", "2021/07~09 实习"],
] as const) test(`accepted: ${bullet} <= ${source}`, () => {
  assert.deepEqual(unsupportedNumericClaims(bullet, source), []);
});

test("a count after a date is not read as the end of a month range", () => {
  assert.notDeepEqual(unsupportedNumericClaims("2021年12月上线", "2021.07-12人团队上线"), []);
});
