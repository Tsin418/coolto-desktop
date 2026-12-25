/** People bring the table they kept before; what it says must arrive, or be said to be left out. */
import assert from "node:assert/strict";
import test from "node:test";

import { readTable } from "../src/tracker/sheet/columns.js";
import { parseDelimited } from "../src/tracker/sheet/delimited.js";
import { planRows, type PlannedRow } from "../src/tracker/sheet/plan.js";
import type { ApplicationStatus } from "../src/tracker/types.js";
import { OLD_SHEETS } from "./support/old-sheets.js";

const NOW = new Date(2026, 11, 25, 12);

function read(name: string, statuses?: ReadonlyMap<number, ApplicationStatus>) {
  const table = readTable(parseDelimited(OLD_SHEETS[name]!), NOW);
  const rows = planRows(table.rows, table.columns, [], NOW, { headings: table.headings, ...(statuses ? { statuses } : {}) });
  return { table, rows };
}
const of = (rows: PlannedRow[], company: string) => rows.find((row) => row.record.companyName === company)!;
const statusOf = (rows: PlannedRow[]) => Object.fromEntries(rows.map((row) => [row.record.companyName, row.record.status]));

test("columns with headings of one's own are read from their cells and marked as guessed", () => {
  const { table, rows } = read("oddHeadings");
  assert.deepEqual(table.columns, ["company", "role", "appliedAt", "status", "channel", "salary"]);
  assert.equal(of(rows, "青橙数科").record.appliedAt?.slice(0, 10), "2026-11-03");
  assert.equal(of(rows, "青橙数科").record.deliveryMethod, "platform_chat");
  assert.match(of(rows, "青橙数科").record.note, /薪资：25k\*14/u);

  const other = readTable(parseDelimited("公司\t岗位\t甲\t乙\t丙\t丁\n星河\t后端\t11.3\t一面\t内推\t25k*14\n云帆\t产品\t11.5\t已投\t官网\t18k"), NOW);
  assert.deepEqual(other.columns, ["company", "role", "appliedAt", "status", "channel", "salary"]);
  assert.deepEqual(other.guessed, [2, 3, 4, 5]);
});

test("a heading row nobody can name is not imported as a job", () => {
  const { table, rows } = read("nothingNamed");
  assert.equal(table.headings[0], "哪家");
  assert.equal(rows.length, 3);
  assert.deepEqual(table.guessed, [0, 1, 2, 4]);
});

test("cells of a column that stays unknown are kept with the notes under their heading", () => {
  const table = readTable(parseDelimited("序号\t公司\t岗位\t后续\n1\t星河\t后端\t下周给消息\n2\t云帆\t产品\t"), NOW);
  assert.deepEqual(table.columns, ["", "company", "role", "note"]);
  const [first] = planRows(table.rows, table.columns, [], NOW, { headings: table.headings });
  assert.equal(first!.record.note, "后续：下周给消息");
});

test("what a status says is not turned into another thing without a word", () => {
  const { rows } = read("statuses");
  assert.deepEqual(statusOf(rows), {
    "A公司": "rejected", "B公司": "rejected", "C公司": "offer", "D公司": "offer", "E公司": "rejected",
    "F公司": "interviewing", "G公司": "applied", "H公司": "applied", "I公司": "no_response",
  });
  assert.ok(of(rows, "A公司").problems.includes("withdrawn"));
  assert.ok(of(rows, "G公司").problems.includes("not_applied"));
  assert.equal(of(rows, "G公司").chosen, false);
  assert.deepEqual(of(rows, "H公司").problems, ["unknown_status"]);
  assert.equal(of(rows, "C公司").record.offer?.decision, "declined");
  assert.equal(of(rows, "D公司").record.offer?.decision, "accepted");

  const merged = read("mergedNotes").rows;
  assert.equal(of(merged, "远山科技有限公司").record.status, "screening");
  assert.match(of(merged, "远山科技有限公司").record.note, /原状态：笔试中/u);
  assert.equal(of(merged, "北辰信息").chosen, false);
  assert.equal(of(read("english").rows, "Globex").chosen, false);
});

test("a status picked in the preview settles the doubt and keeps what was written", () => {
  const { rows } = read("statuses", new Map([[7, "screening"], [6, "applied"]]));
  assert.equal(of(rows, "H公司").record.status, "screening");
  assert.deepEqual(of(rows, "H公司").problems, []);
  assert.equal(of(rows, "H公司").record.note, "原状态：蓝色标记");
  assert.equal(of(rows, "G公司").chosen, true);
});

test("an Offer row with a salary and a last day to answer fills the Offer", () => {
  const terms = (name: string, company: string) => {
    const offer = of(read(name).rows, company).record.offer!;
    return [offer.salary, offer.salaryMonths, offer.replyBy, offer.decision];
  };
  assert.deepEqual(terms("oddHeadings", "赤兔网络"), [42_000, 15, "2026-12-31", "pending"]);
  assert.deepEqual(terms("mergedNotes", "南山汽车"), [32_000, 16, "2026-12-30", "pending"]);
  assert.deepEqual(terms("english", "Initech"), [35_000, 16, "2026-12-31", "pending"]);
  assert.deepEqual(terms("markdown", "甲科技"), [30_000, 15, "2026-12-28", "pending"]);
  assert.deepEqual(terms("splitNotes", "乙科技"), [null, null, "2027-01-10", "pending"]);
  assert.equal(of(read("markdown").rows, "乙科技").record.offer, null);
  // Picking another status takes the Offer away again.
  assert.equal(of(read("markdown", new Map([[0, "rejected"]])).rows, "甲科技").record.offer, null);
});

test("one company written two ways is one; two cities of it are only pointed out", () => {
  const { rows } = read("sameCompanyTwice");
  assert.deepEqual(rows.map((row) => row.chosen), [true, false, false, true, true, false, true, false]);
  assert.deepEqual(rows[3]!.problems, ["maybe_duplicate"]);
  const saved = planRows([["海岸线科技有限公司", "后端"], ["上海银行", "后端"]], ["company", "role"],
    [{ companyName: "海岸线科技", roleName: "后端" }, { companyName: "北京银行", roleName: "后端" }], NOW);
  assert.deepEqual(saved.map((row) => row.problems), [["duplicate_saved"], []]);
});

test("totals, repeated headings and blank lines are no applications", () => {
  const { rows } = read("subtotalsAndBlanks");
  assert.deepEqual(rows.filter((row) => row.chosen).map((row) => row.record.companyName), ["云帆网络", "长风出行"]);
  for (const name of ["小计", "公司"]) assert.ok(of(rows, name).problems.includes("not_a_record"), name);
});

test("every sheet keeps its dates", () => {
  for (const name of ["oddHeadings", "mergedNotes", "english", "onlyTwoNamed", "splitNotes", "markdown", "noCompany"]) {
    const { rows } = read(name);
    assert.deepEqual(rows.filter((row) => row.record.companyName && !row.record.appliedAt), [], name);
  }
});
