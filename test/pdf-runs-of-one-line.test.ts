import assert from "node:assert/strict";
import test from "node:test";

import { extractLayoutText } from "../src/files/pdf-layout.js";
import { withoutRunningEdges } from "../src/files/pdf-page-edges.js";

type Run = readonly [str: string, x: number, y: number, width: number];
const text = (runs: readonly Run[]) => extractLayoutText({ items: runs.map(([str, x, y, width]) => ({
  str, hasEOL: false, width, height: 11, transform: [11, 0, 0, 11, x, y],
})) });

// Word writes each script of a line as its own run. The runs were taken for columns: the role and
// the dates of every job came out at the end of the page, and a phone number got spaces.
test("the runs Word writes for one line are one line", () => {
  assert.equal(text([
    ["138", 60, 776, 17.5], ["-", 77.5, 776, 5.5], ["0000", 83, 776, 23.2], ["-", 106.2, 776, 5.5], ["0000", 111.7, 776, 23.2],
    ["负责", 81, 740, 22], [" ", 103, 740, 3], ["6", 106, 740, 5.8], [" ", 111.8, 740, 3], ["个城市", 114.8, 740, 33],
  ]), "138-0000-0000\n负责 6 个城市");
});

test("roles in the middle and dates at the right margin stay beside their employer", () => {
  const job = (y: number, employer: string, role: string, dates: string): Run[] => [
    [employer, 60, y, 88], [" ", 148, y, 100], [role, 250, y, 66], [" ", 316, y, 130], [dates, 446, y, 65],
    ["●", 60, y - 25, 11], [" ", 71, y - 25, 10], ["负责城市社群运营，月活由", 81, y - 25, 170], [" ", 251, y - 25, 3], ["1.2", 254, y - 25, 14],
    [" ", 268, y - 25, 3], ["万提升到更高", 271, y - 25, 66], ["●", 60, y - 50, 11], [" ", 71, y - 50, 10], ["每周复盘", 81, y - 50, 44],
  ];
  const lines = text([["工作经历", 60, 750, 44], ...job(725, "青禾科技有限公司", "高级运营专员", "2021.03-至今"), ...job(640, "星芒传媒", "内容运营", "2019.07-2021.02")]).split("\n");
  assert.deepEqual(lines.slice(0, 4), ["工作经历", "青禾科技有限公司 高级运营专员 2021.03-至今", "● 负责城市社群运营，月活由 1.2 万提升到更高", "● 每周复盘"]);
  assert.equal(lines[4], "星芒传媒 内容运营 2019.07-2021.02");
});

test("the rows of a table are read as rows", () => {
  const cells = [60, 170, 280, 389];
  // Word fills each cell with one wide space up to the next.
  const row = (y: number, ...texts: string[]): Run[] => texts.flatMap((cell, index): Run[] => [
    [cell, cells[index]!, y, cell.length * 10], [" ", cells[index]! + cell.length * 10, y, 100 - cell.length * 10]]);
  assert.deepEqual(text([...row(770, "姓名", "沈知夏", "性别", "女"), ...row(745, "电话", "13800000", "邮箱", "x@example"), ...row(719, "现居地", "杭州", "求职意向", "用户运营"),
    ["教育经历", 60, 693, 44], ...row(667, "2015.09", "临海大学", "新闻学", "本科"), ["工作经历", 60, 642, 44],
    ...row(616, "2021.03", "青禾科技有限公司", "运营部", "高级专员"), ["1、负责 6 个城市的社群运营，月活由 1.2 万提升至 3.4 万", 60, 590, 278],
    ["2、搭建用户分层看板，每周输出一份复盘报告", 60, 565, 226], ...row(540, "2019.07", "星芒传媒", "内容部", "内容运营"),
    ["1、撰写推文 120 篇，平均阅读 8,600 次", 60, 500, 190]]).split("\n").slice(0, 7),
  ["姓名 沈知夏 性别 女", "电话 13800000 邮箱 x@example", "现居地 杭州 求职意向 用户运营", "教育经历", "2015.09 临海大学 新闻学 本科",
    "工作经历", "2021.03 青禾科技有限公司 运营部 高级专员"]);
});

test("a time line keeps each date with its job", () => {
  assert.equal(text([
    ["工作经历", 30, 746, 42], ["2021.03 – 至今", 30, 728, 62], ["青禾科技 · 运营", 135, 728, 80], ["搭建看板", 135, 714, 44],
    ["2019.07 – 2021.02", 30, 677, 78], ["星芒传媒 · 编辑", 135, 677, 80], ["撰写推文", 135, 663, 44],
    ["教育经历", 30, 636, 42], ["2015.09 – 2019.06", 30, 618, 78], ["临海大学", 135, 618, 44], ["本科", 135, 604, 22],
  ]), "工作经历\n2021.03 – 至今 青禾科技 · 运营\n搭建看板\n2019.07 – 2021.02 星芒传媒 · 编辑\n撰写推文\n教育经历\n2015.09 – 2019.06 临海大学\n本科");
});

// A browser names some letters by their radical: nobody could find 人 in "沈知夏的个⼈简历".
test("letters named by their radical, icons and wide-set names are readable", () => {
  assert.equal(text([["个⼈简历 第1⻚", 30, 700, 70]]), "个人简历 第1页");
  assert.equal(text([["\ue717 138-0000-0000", 30, 700, 80]]), "138-0000-0000");
  assert.equal(text([["\uf0b7", 30, 700, 5], ["搭建看板", 41, 700, 44]]), "• 搭建看板");
  assert.equal(text([["沈 知 夏", 30, 700, 60]]), "沈知夏");
});

test("a header and a page number on every page do not stand inside a list", () => {
  assert.deepEqual(withoutRunningEdges(["沈知夏的简历\n整理反馈 44 条\n第 1 页 / 共 2 页", "沈知夏的简历\n整理反馈 53 条\n第 2 页 / 共 2 页"]),
    ["沈知夏的简历\n整理反馈 44 条", "整理反馈 53 条"]);
  assert.deepEqual(withoutRunningEdges(["A\n到场 100 人\n1", "B\n到场 107 人\n2"]), ["A\n到场 100 人", "B\n到场 107 人"]);
  const own = ["教育经历\n整理反馈 1 条", "工作经历\n整理反馈 2 条"];
  assert.deepEqual(withoutRunningEdges(own), own, "lines that differ in a number are not the same line");
  assert.deepEqual(withoutRunningEdges(["一页\n2026"]), ["一页\n2026"]);
});

// The degree of the second school was taken for a footer and disappeared.
test("two pages that end with the same fact both keep it, a footer stays once", () => {
  const pages = ["青禾大学\n本科", "蓝湖大学\n本科"];
  assert.deepEqual(withoutRunningEdges(pages, [60, 412]), pages);
  assert.deepEqual(withoutRunningEdges(pages), pages, "without heights nothing is certain");
  assert.deepEqual(withoutRunningEdges(["青禾大学\n本科\n1", "蓝湖大学\n本科\n2"], [30, 30]), pages, "the height is that of the page number");
  assert.deepEqual(withoutRunningEdges(["青禾大学\n沈知夏 138-0000-0000", "蓝湖大学\n沈知夏 138-0000-0000"], [30, 30.5]),
    ["青禾大学\n沈知夏 138-0000-0000", "蓝湖大学"]);
  assert.deepEqual(withoutRunningEdges(["甲\n保密", "乙\n保密", "丙\n保密"], [30, 31, 300]), ["甲\n保密", "乙", "丙"]);
});

// Each left edge was tried as a column: a drawing with 6000 labels took 25 seconds.
test("a page strewn with thousands of labels is read in a moment", () => {
  const started = performance.now();
  text(Array.from({ length: 6_000 }, (_, index) => ["p", (index * 7919) % 119_000, (index * 104_729) % 84_000, 5] as Run));
  const took = performance.now() - started;
  assert.ok(took < 3000, `${took.toFixed(0)} ms`);
});

// A narrow date cell wraps: the month of the end date stood alone on a line below the job.
test("a period that wraps inside its cell is one period", () => {
  const job = (y: number, first: string, rest: string): Run[] => [
    [first, 60, y, 95], [rest, 60, y - 16, 22], ["星芒传媒", 170, y, 44], ["内容运营", 280, y, 44], ["撰写推文 120 篇", 60, y - 40, 90]];
  for (const [first, rest, whole] of [["2019 年 7 月-2021 年", "2 月", "2019 年 7 月-2021 年 2 月"],
    ["2021.03 –", "至今", "2021.03 – 至今"], ["Mar 2021 –", "Present", "Mar 2021 – Present"], ["2019/7-", "2021/2", "2019/7- 2021/2"]] as const) {
    assert.equal(text(job(500, first, rest)), `${whole} 星芒传媒 内容运营\n撰写推文 120 篇`);
  }
});

test("what is not the rest of the period above it stays on its own line", () => {
  assert.equal(text([["2015.09-2019.06", 60, 500, 80], ["2019.07-至今", 60, 484, 66]]), "2015.09-2019.06\n2019.07-至今");
  assert.equal(text([["2019 年", 60, 500, 40], ["2 月活动 3 场", 60, 484, 66]]), "2019 年\n2 月活动 3 场");
  assert.equal(text([["2021.03 –", 60, 500, 50], ["至今", 200, 484, 22]]), "2021.03 –\n至今", "another cell");
  assert.equal(text([["2021.03 –", 60, 500, 50], ["至今", 60, 420, 22]]), "2021.03 –\n至今", "far below");
  assert.equal(text([["2021.03 –", 60, 500, 50], ["2019.07", 60, 484, 40]]), "2021.03 –\n2019.07", "the next job; no end is invented");
  assert.equal(text([["2021.03 –", 60, 500, 50], ["2020.01 –", 60, 488, 50], ["至今", 60, 476, 22]]), "2021.03 –\n2020.01 – 至今", "the line right above it");
});
