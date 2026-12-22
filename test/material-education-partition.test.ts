import assert from "node:assert/strict";
import test from "node:test";

import { assertSingleEducationPeriod } from
  "../src/experience/material-partition.js";

test("one new education target rejects two explicit education periods", () => {
  assert.throws(() => assertSingleEducationPeriod([
    "A大学｜2016.09–2020.06",
    "B大学｜2020年9月 至 2022年6月",
  ].join("\n")), /拆成独立教育经历/u);
});

test("one education period and ordinary coursework dates remain accepted", () => {
  assert.doesNotThrow(() => assertSingleEducationPeriod(
    "A University · 2020-09 至 2022-06\n2021 年完成数据库课程项目",
  ));
  assert.doesNotThrow(() => assertSingleEducationPeriod(
    "A University · Master of Science",
  ));
});

// Word sets a small space between numbers and Chinese letters, and every template has its own dates.
test("two education periods are seen in every spelling of a date", () => {
  for (const [first, second] of [
    ["2015 年 9 月至 2019 年 6 月", "2019 年 9 月至今"], ["2015.09 ～ 2019.06", "2019.09 ～ 2022.06"],
    ["（2015/9-2019/6）", "（2019/9-2022/6）"], ["Sept 2015 – June 2019", "Sept 2019 – Present"], ["09/2015 - 06/2019", "09/2019 - 06/2022"],
  ]) {
    assert.throws(() => assertSingleEducationPeriod(`A大学 ${first}\nB大学 ${second}`), /拆成独立教育经历/u, first);
    assert.doesNotThrow(() => assertSingleEducationPeriod(`A大学 ${first}\n${first}`), first);
  }
  assert.doesNotThrow(() => assertSingleEducationPeriod("2015.09-2019.06 A大学\n2015年9月至2019年6月，GPA 3.70 2.10"));
});
