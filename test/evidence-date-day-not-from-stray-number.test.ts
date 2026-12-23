import assert from "node:assert/strict";
import { test } from "node:test";
import { unsupportedNumericClaims } from "../src/resume/evidence-dates.js";

// The day of a date needs a source that has that date or writes the number as a day.
for (const [bullet, source] of [
  ["2021年5月12日上线", "2021-05 上线，团队 12 人"],
  ["2021年5月5日上线", "2021-05 上线，团队 5 人"],
  ["Launched on May 12, 2021", "Launched in May 2021 with a team of 12"],
  ["2021年5月12日上线", "2021-06-12 上线，2021-05 立项"],
] as const) test(`a stray number is no day: ${bullet} <= ${source}`, () => {
  assert.notDeepEqual(unsupportedNumericClaims(bullet, source), []);
});

for (const [bullet, source] of [
  ["2021年5月12日上线", "2021.05.12 上线"],
  ["2021年5月12日上线", "2021年5月上线，12日发布"],
  ["2021年5月3日结束", "2021年5月1日-3日 培训"],
  ["2021年5月1日开始", "2021年5月1-3日 培训"],
  ["2021年5月12日决赛", "2021.05.10-12 参加比赛"],
  ["Final on May 14, 2021", "May 12-14, 2021 hackathon"],
  ["12 May 2021", "May 12th, 2021"],
  ["2021年5月12日上线", "2021年5月上线，12号发布，团队 12 人"],
] as const) test(`a stated day stays: ${bullet} <= ${source}`, () => {
  assert.deepEqual(unsupportedNumericClaims(bullet, source), []);
});
