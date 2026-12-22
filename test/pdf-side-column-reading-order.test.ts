import assert from "node:assert/strict";
import test from "node:test";

import { extractLayoutText } from "../src/files/pdf-layout.js";

type Line = readonly [str: string, x: number, y: number, width: number];

function page(lines: readonly Line[]) {
  return { items: lines.map(([str, x, y, width]) => ({
    str, hasEOL: false, width, height: 10, transform: [1, 0, 0, 1, x, y],
  })) };
}

// Positions as pdf.js reports them for a resume with a 150 pt side column.
const SIDE: Line[] = [
  ["陈晓岚", 42.7, 715.5, 58.5], ["联系方式", 42.7, 684.8, 45.6], ["13800000000", 42.7, 660, 62.9],
  ["xiaolan.chen@example.com", 42.7, 637.5, 129.9], ["技能", 42.7, 612, 22.8],
  ["Go、Kafka、Redis", 42.7, 587.3, 83.6], ["MySQL、Docker", 42.7, 564.8, 75.9],
];
const MAIN: Line[] = [
  ["工作经历", 215.2, 721.5, 58.5], ["云帆电商 后端开发工程师", 215.2, 695.3, 149.1],
  ["拆分为 6 个 Go 服务，核心接口 P99 从", 215.2, 672.8, 338.4], ["820ms 降至 210ms。", 215.2, 660, 96.6],
  ["对账差错率由 0.8% 降至", 215.2, 637.5, 322.3], ["0.05%。", 215.2, 624.8, 37.9],
  ["项目经历", 215.2, 594, 58.5],
];

test("a side column never lands inside a sentence of the main column", () => {
  const text = extractLayoutText(page([...SIDE, ...MAIN]));
  assert.match(text, /核心接口 P99 从\n820ms 降至 210ms。/u);
  assert.match(text, /由 0\.8% 降至\n0\.05%。/u);
  assert.equal(text, `${SIDE.map(([str]) => str).join("\n")}\n\n${MAIN.map(([str]) => str).join("\n")}`);
});

test("a full-width title and footer keep their place around the columns", () => {
  const text = extractLayoutText(page([
    ...MAIN, ...SIDE,
    ["陈晓岚的个人简历（2026 年版），应聘后端开发工程师", 60, 760, 420],
    ["以上内容均可提供证明材料，欢迎随时联系", 60, 540, 400],
  ]));
  const at = (part: string) => text.indexOf(part);
  assert.ok(at("个人简历") < at("联系方式"));
  assert.ok(at("MySQL") < at("工作经历"));
  assert.ok(at("项目经历") < at("以上内容"));
});

// Both halves start at the same height with the same line spacing, so every line has one opposite.
// They were read across: the internship's work landed in the middle of the course project.
test("two equal columns are read one after the other although their lines are level", () => {
  const left: Line[] = [
    ["实习经历", 36, 600, 45], ["青禾科技 用户运营实习生", 36, 584, 130], ["负责 4 个用户社群的日常运营，整理反馈并按", 36, 568, 235],
    ["问题类型归类提交给产品同学", 36, 552, 140], ["每周统计社群活跃数据，输出 12 份周报，帮助", 36, 536, 238], ["运营组调整活动时间", 36, 520, 100],
    ["参与一次新人礼活动，社群新增用户 860 人", 36, 504, 220], ["星芒传媒 数据分析实习生", 36, 488, 130],
  ];
  const right: Line[] = [
    ["项目经历", 300, 600, 45], ["校园二手书交易小程序", 300, 584, 120], ["4 人小组，担任组长，负责需求调研和数据库", 300, 568, 236],
    ["设计，回收问卷 156 份", 300, 552, 120], ["设计 7 张数据表，用 MySQL 实现图书检索与", 300, 536, 230], ["订单管理，课程成绩 92 分", 300, 520, 130],
    ["Excel、SQL、Python、PPT，英语六级", 300, 504, 190],
  ];
  // The school in the table above ends where the strip between the columns is.
  const text = extractLayoutText(page([["林小禾的个人简历", 36, 680, 120], ["2023.09 – 2027.06", 44, 650, 104],
    ["临海大学", 200, 650, 97], ["信息管理与信息系统", 350, 650, 130], ...left, ...right]));
  assert.match(text, /2023\.09 – 2027\.06 临海大学 信息管理与信息系统/u);
  assert.match(text, /日常运营，整理反馈并按\n问题类型归类/u);
  assert.match(text, /需求调研和数据库\n设计，回收问卷/u);
  assert.ok(text.indexOf("星芒传媒") < text.indexOf("项目经历"));
});

test("dates at the right margin stay in the row of their employer", () => {
  const rows = ["云帆电商", "星河科技", "远山数据", "海岭大学"].flatMap((name, index): Line[] => [
    [name, 40, 700 - index * 60, 60], [`20${20 + index}.01 - 20${21 + index}.06`, 480, 700 - index * 60, 70],
    [`${name}的职责与成果说明`, 40, 680 - index * 60, 180],
  ]);
  const text = extractLayoutText(page(rows));
  for (const [index, name] of ["云帆电商", "星河科技", "远山数据", "海岭大学"].entries()) {
    assert.ok(text.includes(`${name} 20${20 + index}.01`), text);
  }
});

test("section labels beside their text stay with that text", () => {
  const text = extractLayoutText(page([
    ["教育经历", 40, 700, 45], ["海岭大学 计算机科学与技术 本科", 130, 700, 200], ["GPA 3.7/4.0，排名前 10%", 130, 684, 150],
    ["工作经历", 40, 650, 45], ["云帆电商 后端开发工程师", 130, 650, 160], ["负责订单中台的服务拆分", 130, 634, 150],
    ["专业技能", 40, 600, 45], ["Go、Kafka、Redis", 130, 600, 110], ["MySQL、Docker", 130, 584, 90],
  ]));
  assert.match(text, /教育经历 海岭大学[\s\S]*工作经历 云帆电商[\s\S]*专业技能 Go/u);
});

// With one line height for the whole page every line of the side column has a line opposite.
test("a side column whose lines are all level is told by its own section headings", () => {
  const side: Line[] = [["林之遥", 30, 800, 27], ["139-0000-0000", 30, 785, 66], ["zhiyao.lin@example.test", 30, 770, 104], ["教育经历", 30, 755, 36],
    ["海岭大学 工业设计", 30, 740, 75], ["2014.09 – 2018.06", 30, 725, 78], ["技能", 30, 710, 18], ["Figma、Sketch", 30, 695, 64], ["用户访谈", 30, 680, 36]];
  const main: Line[] = [["工作经历", 183, 800, 36], ["青禾科技有限公司｜设计师", 183, 785, 135], ["负责 6 个城市的结算流程，完成率由 61% 提升至 78%，并沉淀出一套", 196, 770, 361],
    ["设计规范", 196, 755, 36], ["搭建用户分层看板，每周输出一份复盘报告", 196, 740, 171], ["星芒传媒｜视觉设计", 183, 725, 81], ["产出 120 张海报，平均阅读 8,600 次", 196, 710, 149],
    ["协调 3 位设计师完成改版", 196, 695, 101], ["项目经历", 183, 680, 36], ["校园地图改版", 183, 665, 54], ["访谈 24 位同学，重画 3 条主路线", 183, 650, 134]];
  const text = extractLayoutText(page([...side, ...main]));
  assert.equal(text, `${side.map(([str]) => str).join("\n")}\n\n${main.map(([str]) => str).join("\n")}`);
});

test("two dates in a side column that happen to be level do not make it a time line", () => {
  const side: Line[] = [["2014.09 – 2018.06", 30, 704, 78], ["海岭大学 工业设计", 30, 693, 75], ["2018.09 – 2021.06", 30, 674, 78],
    ["海岭大学 设计学 硕士", 30, 664, 86], ["附加信息", 30, 634, 42], ["英语六级", 30, 620, 36], ["PMP", 30, 604, 20]];
  const main: Line[] = [["青禾科技有限公司", 183, 704, 135], ["负责 6 个城市的社群运营，沉淀活动", 196, 688, 361], ["流程", 196, 674, 36],
    ["搭建用户分层看板", 196, 658, 171], ["星芒传媒", 183, 643, 81], ["撰写推文 120 篇", 196, 627, 149], ["协调改版", 196, 613, 100]];
  assert.match(extractLayoutText(page([...side, ...main])), /PMP\n\n青禾科技有限公司\n负责/u);
});
