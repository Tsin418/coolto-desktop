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
