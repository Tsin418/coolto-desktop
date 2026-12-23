import assert from "node:assert/strict";
import test from "node:test";
import { unsupportedNumericClaims } from "../src/resume/evidence-dates.js";

// A month or a day that the source states only inside another date belongs to that date:
// "2020年5月" does not make "2021年5月" a date of the source.
const refused: Array<[string, string, string[]]> = [
  ["2021年5月晋升", "2020年5月入职，2021年3月晋升", ["5"]],
  ["2021/05 晋升", "2020-05 入职，2021-03 晋升", ["5"]],
  ["Promoted in May 2021", "Joined May 2020, promoted Mar 2021", ["May 2021"]],
  ["2021年5月12日获奖", "2020年3月12日入职，2021年5月获奖", ["12"]],
  ["2021年5月12日决赛", "2020.05.10-12 参加比赛，2021年5月进入决赛", ["12"]],
];
const held: Array<[string, string]> = [
  ["2021年5月转正", "2021年：3月入职，5月转正"],
  ["2021年5月获奖", "2021年3月、5月两次获奖"],
  ["2021年5月离职", "2020年12月至2021年5月任职"],
  ["2021年5月转正", "2020年5月入职，次年5月转正，时为2021年"],
  ["Promoted in May 2021", "Joined in 2021. In May the team promoted me."],
  ["2021年5月12日决赛", "2021.05.10-12 参加比赛"],
  ["2021年5月3日结束", "2021年5月1-3日参加比赛"],
  ["2021年5月12日决赛", "2021年5月10日至12日参加比赛"],
  ["May 12, 2021", "Spoke at the conference, May 12-14, 2021"],
  ["2021年5月12日", "5月12日提交，2021年完成"],
];

for (const [text, source, expected] of refused) {
  test(`"${text}" is not held by "${source}"`, () => {
    assert.deepEqual(unsupportedNumericClaims(text, source), expected);
  });
}
for (const [text, source] of held) {
  test(`"${text}" is held by "${source}"`, () => {
    assert.deepEqual(unsupportedNumericClaims(text, source), []);
  });
}
