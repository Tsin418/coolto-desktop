import assert from "node:assert/strict";
import { test } from "node:test";
import { unsupportedNumericClaims } from "../src/resume/evidence-dates.js";
// A number that touches Latin letters ("RMB500", "$1.2bn", "Top30%", "10w+") is still a claim.
for (const [bullet, source] of [
  ["节省成本 RMB900", "节省成本 RMB500"], ["Revenue of USD9.9 million", "Revenue of USD1.2 million"],
  ["Revenue of $9.9bn", "Revenue of $1.2bn"], ["绩效 Top3%", "绩效 Top30%"], ["服务用户 90w+", "服务用户 10w+"],
] as const) test(`altered: ${bullet} <= ${source}`, () => {
  assert.notDeepEqual(unsupportedNumericClaims(bullet, source), []);
});
for (const [bullet, source] of [
  ["服务用户 10万+", "服务用户 10w+"], ["Revenue of $1.2 billion", "Revenue of $1.2bn"], ["raised RMB 5 million", "raised RMB5 million"],
  ["粉丝 10万+", "粉丝 10W+"], ["日活 100万", "日活 100W DAU"],
] as const) test(`true: ${bullet} <= ${source}`, () => {
  assert.deepEqual(unsupportedNumericClaims(bullet, source), []);
});
// A capital "W" is watts as often as 万: without a "+" or a metric it vouches for no figure in 万.
for (const [bullet, source] of [
  ["管理 100万设备", "管理 100W 设备"], ["覆盖 20万用户", "单机 20W功耗"], ["65万用户", "65W快充"],
] as const) test(`watts are not 万: ${bullet} <= ${source}`, () => {
  assert.notDeepEqual(unsupportedNumericClaims(bullet, source), []);
});
