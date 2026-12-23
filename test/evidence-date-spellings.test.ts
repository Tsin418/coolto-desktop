import assert from "node:assert/strict";
import test from "node:test";

import { materialNumbers, missingNumbers, unsupportedNumbers } from "../src/experience/material-ingestion-inventory.js";
import { unsupportedNumericClaims } from "../src/resume/evidence-dates.js";
import { validateNumbers } from "../src/resume/excerpt-validation.js";

const SAME = {
  "2021-03": ["2021.03", "2021.3", "2021-03", "2021/3", "2021/03", "2021年3月", "2021 年 03 月", "２０２１年３月",
    "Mar 2021", "Mar. 2021", "March 2021", "MARCH, 2021", "2021 Mar", "03/2021", "03.2021"],
  "2021-10": ["2021.10", "2021-10", "2021年10月", "Oct 2021", "October 2021", "10/2021"],
  "2021-03-15": ["2021.03.15", "2021-3-15", "2021/03/15", "2021年3月15日", "2021 年 3 月 15 号", "Mar 15, 2021",
    "March 15th, 2021", "15 March 2021"],
} as const;

const binding = (claim: string, quote: string) =>
  ({ bulletId: "b", sourceExperienceId: "e", bulletText: claim, matchedRequirementIds: [],
    excerpts: [{ sourceQuote: quote }] }) as unknown as Parameters<typeof validateNumbers>[0];

test("the same date in another spelling is supported, both ways", () => {
  for (const spellings of Object.values(SAME)) {
    for (const source of spellings) for (const claim of spellings) {
      assert.deepEqual(unsupportedNumericClaims(`自 ${claim} 起负责增长`, `${source} 起负责增长`), [], `${claim} from ${source}`);
      assert.doesNotThrow(() => validateNumbers(binding(`自 ${claim} 起负责增长`, `${source} 起负责增长`)));
    }
  }
  assert.deepEqual(unsupportedNumericClaims("2021年3月 – 2022年6月", "2021.03-2022.06"), []);
  assert.deepEqual(unsupportedNumericClaims("2021.03 – 2021.06", "2021年3月至6月"), []);
  assert.deepEqual(unsupportedNumericClaims("2021.03 – 2021.06", "Mar–Jun 2021"), []);
  assert.deepEqual(unsupportedNumericClaims("2021.03 个人项目上线", "2021年3月个人项目上线"), []);
});

test("another month, a month that was filled in and an invented end stay refused", () => {
  const refused: Array<[claim: string, source: string]> = [
    // Another month, also when its number stands somewhere else in the source.
    ["2021年5月上线", "2021.03 上线，团队 5 人"], ["2021.05 上线", "2021年3月上线，团队 5 人"],
    ["May 2021", "Mar 2021"], ["May 2021", "2021.03"], ["2021.05", "Mar 2021, 5 people"],
    ["2021.1", "2021.10"], ["2021.10", "2021年1月"], ["2020年3月", "2021.03"],
    // The source has no month, or no day.
    ["2021年3月", "2021年"], ["Mar 2021", "2021"], ["2021.03", "2021 年上线"], ["March 2021", "2021年上线"],
    ["2021年3月15日", "2021.03"], ["Mar 15, 2021", "Mar 2021"],
    // The source has no end.
    ["2021.03 – 2022.06", "2021年3月至今"], ["Mar 2021 – Jun 2022", "2021.03 - present"],
    ["2021年3月 – 2021年12月", "Mar 2021"],
  ];
  for (const [claim, source] of refused) {
    assert.notDeepEqual(unsupportedNumericClaims(claim, source), [], `${claim} from ${source}`);
    assert.throws(() => validateNumbers(binding(claim, source)), /numbers absent/u);
  }
});

test("a date of the source does not become a source for other numbers, and amounts stay amounts", () => {
  assert.deepEqual(unsupportedNumericClaims("带领 3 人团队", "2021.03 入职"), ["3"]);
  assert.deepEqual(unsupportedNumericClaims("带领 3 人团队", "Joined in Mar 2021"), ["3"]);
  assert.deepEqual(unsupportedNumericClaims("营收 2021.03 万元", "2021年3月入职"), ["20210300"]);
  assert.deepEqual(unsupportedNumericClaims("增长 2021.03%", "2021年3月入职"), ["2021.03"]);
  // What was supported before stays supported.
  assert.deepEqual(unsupportedNumericClaims("2021年5月上线推荐系统", "2021 年：3 月立项，5 月上线"), []);
  assert.deepEqual(unsupportedNumericClaims("May 2021 launch", "In 2021: started in March, launched in May"), []);
  assert.deepEqual(unsupportedNumericClaims("Launched May 2021", "2021 年 5 月上线"), []);
});

test("a message names the date as it was written", () => {
  assert.deepEqual(unsupportedNumericClaims("Launched in May 2021", "2021 年上线"), ["May 2021"]);
  assert.deepEqual(unsupportedNumericClaims("2021.05 上线", "2021 年上线"), ["2021.05"]);
});

test("an import may write a date of the material in another spelling, and only that date", () => {
  for (const [source, recorded] of [["2021年3月入职", "2021.03 入职"], ["2021.03 入职", "2021年3月入职"],
    ["Joined Mar 2021", "2021-03 入职"], ["2021-03-15 上线", "2021年3月15日上线"]] as const) {
    assert.deepEqual(missingNumbers(materialNumbers(source), recorded), [], recorded);
    assert.deepEqual(unsupportedNumbers(recorded, source), [], recorded);
  }
  assert.deepEqual(missingNumbers(materialNumbers("2021年3月入职"), "2021.05 入职"), ["2021年3月"]);
  assert.deepEqual(unsupportedNumbers("2021.05 入职", "2021年3月入职"), ["5"]);
  assert.deepEqual(unsupportedNumbers("Joined Mar 2021", "2021 年入职"), ["Mar 2021"]);
});
