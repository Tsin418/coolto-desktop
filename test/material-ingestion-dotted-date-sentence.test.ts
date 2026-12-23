import assert from "node:assert/strict";
import { test } from "node:test";
import { materialCriticalTexts } from "../src/experience/material-ingestion-inventory.js";

test("the dots of a dated sentence do not cut it", () => {
  for (const sentence of [
    "2021.03.01 上线新系统，转化率提升 12%。",
    "2021.03 上线新系统，转化率提升 3.5%。",
  ]) assert.deepEqual(materialCriticalTexts(sentence), [sentence]);
});

test("a real full stop still ends a sentence", () => {
  assert.deepEqual(materialCriticalTexts("上线新系统，转化率提升 12%. Next we launch the dashboard."),
    ["上线新系统，转化率提升 12%.", "Next we launch the dashboard."]);
  assert.deepEqual(materialCriticalTexts("We launched it in 2021. 5 dashboards were built."),
    ["We launched it in 2021.", "5 dashboards were built."]);
});
