import assert from "node:assert/strict";
import test from "node:test";

import { splitEvidenceFacts } from "../src/resume/evidence-facts.js";
import { sourceEvidenceRanges } from "../src/resume/evidence-ranges.js";

const facts = (text: string) => splitEvidenceFacts(text).map((range) => range.text);

// "… directed evolution.” / J. Fict. / Biochem. / 2023; 41(6): 1123–1137" were four bullets.
test("a reference, patent, certificate, award or exhibition stays one fact", () => {
  for (const line of [
    "Petrović-Ångström E, Hale M, Osei K. “Thermostable PET hydrolases by directed evolution.” J. Fict. Biochem. 2023; 41(6): 1123–1137.",
    "Smith, J., & Doe, A. (2020). Deep learning for maps of small cities. Journal of Fake Results, 12(3), 45–67. https://doi.org/10.1234/jfr.2020.45",
    "US Patent No. 10,123,456 B2. Method for cooling batteries in electric buses. Granted 2021.",
    "AWS Certified Solutions Architect – Associate. Amazon Web Services. Issued May 2022. Credential ID ABC-123.",
    "“Light and Water.” Solo exhibition. Gallery Nord, Berlin, 2019.",
    "Worked with Dr. Lee and Prof. Ng at Foo Inc. on release v2.0 of the scheduler vs. the old one.",
    "Upgraded to v3. 2 weeks ahead of plan.",
    "王五, 李四. 城市道路研究[J]. 测绘学报, 2021, 50(3): 321-330.",
    "发明专利：一种电池散热装置。专利号 ZL201910123456.7。授权日 2021-03-05。",
    "个展《你是谁？》，北京，某某画廊，2020 年 5 月。",
    "Kowalska, Anna. “Reading Aloud in Primary Schools.” Teaching Tomorrow 14, no. 2 (2018): 33–51.",
    "A. Rossi, B. Chen and C. Diallo, “Fast solvers for sparse systems,” in Proc. 9th Fict. Conf. Comput. Math., Lisbon, 2017, pp. 101–110.",
    "Salt / Tide. Group show curated by Ina Vogt. Kunsthalle Fikt, Basel. Sept.–Nov. 2021.",
    "What Remains? Photographs and letters. Solo show, Studio 5, Porto, 2018.",
    "Responsible for i.e. scheduling, payroll etc. at Kern & Sons Ltd. in Leeds.",
    "Maintained the docs at https://docs.example.org/v2.1/guide.html for release 4.0.",
    "刘洋，周敏。社区老人用药情况调查。护理学报，2020。",
    "实用新型专利《一种便携式输液架》。申请号 202020123456.7。第二发明人。",
    "教师资格证（高中语文）。证书编号：20133700123456。",
    "黄磊，孙倩，周毅。山区公路边坡监测方法研究。公路工程，2022 年第 3 期。",
    "外观设计专利：儿童水杯。专利号 ZL201830456789.1。授权公告日 2019 年 1 月。",
    "省级优秀教师。某省教育厅。2016 年 9 月。",
    "宁波市技术能手。某市总工会。2022 年 5 月",
    "先进工作者。北原铁路局第三工务段。2015 年 1 月。",
    "2021 年。城市设计竞赛二等奖。某市规划设计研究院",
  ]) assert.deepEqual(facts(line), [line]);
});

test("a line that holds several sentences is still divided into them", () => {
  const lines: Array<[string, number]> = [
    ["Led a team of 5. Cut costs by 20%. Won an award.", 3],
    ["Managed 9 accounts in two regions. Coached 28 players aged 12 to 14. Opened a new branch in 2019.", 3],
    ["负责 3 条产线的排产。协调 5 个班组。", 2],
    ["整理档案 3000 份。协助市教育局完成年检。2021 年获评优秀员工。", 3],
    ["1. Led the support team. 2. Built the help centre. 3. Trained 14 people.", 3],
    ["Drove 480 km a day for Hale Bros. Ltd. and kept a clean record. Handled 30 stops per shift.", 2],
    ["Sold 120 bikes in 2021. Opened a second shop in St. Ives.", 2],
    ["Wrote 12 articles for J. Lund at Oslo Univ. Press and edited 3 books. Spoke at 5 conferences in Europe.", 2],
  ];
  for (const [line, count] of lines) assert.equal(facts(line).length, count, JSON.stringify(facts(line)));
  assert.deepEqual(facts("1. Led the support team. 2. Built the help centre."),
    ["Led the support team.", "Built the help centre."]);
});

test("each line is a fact of its own and its range names exactly that text", () => {
  const content = "Selected works\nHale M, Osei K. Maps of small rivers. Fict. Geogr. 2021; 4(1): 11–19.\n\n  教学三年。带班 2 个。";
  const ranges = splitEvidenceFacts(content);
  assert.deepEqual(ranges.map((range) => range.text), [
    "Selected works", "Hale M, Osei K. Maps of small rivers. Fict. Geogr. 2021; 4(1): 11–19.", "教学三年。", "带班 2 个。"]);
  for (const { start, end, text } of ranges) assert.equal(content.slice(start, end), text);
});

test("a draft from before keeps the facts its evidence ids name", () => {
  const line = "Best Paper Award. Int. Conf. on Fake Vision. Bangkok, 2021.";
  assert.equal(sourceEvidenceRanges({ evidenceSplit: "sentences-v2" }, line).length, 4);
  assert.equal(sourceEvidenceRanges({ evidenceSplit: "sentences-v3" }, line).length, 1);
});
