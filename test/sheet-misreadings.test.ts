/** Ways a real table was read wrong: a wrong entry is worse than one that says it could not be read. */
import assert from "node:assert/strict";
import test from "node:test";

import { readTable } from "../src/tracker/sheet/columns.js";
import { compareCompanies, companyKey } from "../src/tracker/sheet/company.js";
import { parseDelimited } from "../src/tracker/sheet/delimited.js";
import { planRows } from "../src/tracker/sheet/plan.js";
import { sheetStatus } from "../src/tracker/sheet/words.js";

const NOW = new Date(2026, 11, 25, 12);
function read(...lines: string[]) {
  const table = readTable(parseDelimited(lines.map((line) => line.replace(/\|/gu, "\t")).join("\n")), NOW);
  return { table, records: planRows(table.rows, table.columns, [], NOW, { headings: table.headings }).map((row) => row.record) };
}

test("an Offer that is awaited, missing or gone is not recorded as an Offer", () => {
  const read = (text: string) => sheetStatus(text)?.status;
  for (const text of ["等offer", "待offer", "终面通过，等offer", "waiting for offer", "offer还没发"]) assert.equal(read(text), "interviewing", text);
  for (const text of ["无offer", "没拿到offer", "no offer"]) assert.equal(read(text), "rejected", text);
  for (const text of ["offer撤回了", "offer毁约", "offer已过期", "取消面试", "面试取消了", "没去面试"]) assert.equal(read(text), undefined, text);
  for (const text of ["口头offer", "等到了offer", "offer待答复", "待入职", "谈薪中"]) assert.equal(read(text), "offer", text);
  assert.equal(sheetStatus("暂不投递")?.notApplied, true);
});

test("pay whose month or year nobody said is filled only when it can only be monthly", () => {
  const salary = (company: string, pay: string) => {
    const offer = read("公司|岗位|状态|薪资", `${company}|${company === "Acme" ? "SWE" : "开发"}|offer|${pay}`).records[0]!.offer;
    return offer?.salary === null || !offer ? null : [offer.salary, offer.salaryPeriod];
  };
  assert.equal(salary("Acme", "$120,000"), null);
  assert.equal(salary("Acme", "65k"), null);
  assert.equal(salary("甲公司", "30万"), null);
  assert.equal(salary("甲公司", "120k base"), null);
  assert.deepEqual(salary("甲公司", "25k"), [25_000, "month"]);
  assert.deepEqual(salary("甲公司", "年薪30万"), [300_000, "year"]);
  assert.deepEqual(salary("甲公司", "月薪1万5"), [15_000, "month"]);
  assert.deepEqual(salary("甲公司", "2万8千"), [28_000, "month"]);
  assert.deepEqual(salary("甲公司", "1万5*13"), [15_000, "month"]);
});

test("the first record of a table without headings is not taken for the headings", () => {
  for (const lines of [
    ["拼多多|运营专员|3/1|已投递|官网", "携程|酒店运营|3/2|一面|猎聘"],
    ["字节跳动|产品经理|已投递|官网|上海"],
    ["拼多多|运营专员|已投递", "携程|酒店运营|一面"],
    ["星河有限公司|后端开发|2026-03-01|8k", "云帆|开发|2026-03-02|9k"],
  ]) {
    const { records } = read(...lines);
    assert.equal(records.length, lines.length, lines[0]);
    assert.equal(records[0]!.companyName, lines[0]!.split("|")[0]);
    assert.equal(records[0]!.roleName, lines[0]!.split("|")[1]);
  }
});

test("a heading is not taken for another field, and its cells are kept", () => {
  const { records } = read("公司性质|公司名称|岗位|更新时间|HR面|期望薪资|评分", "国企|甲公司|开发|3/9|3/5|20k|5");
  const [first] = records;
  assert.equal(first!.companyName, "甲公司");
  assert.equal(first!.appliedAt, null);
  assert.equal(first!.contact, null);
  for (const kept of ["公司性质：国企", "更新时间：3/9", "HR面：3/5", "期望薪资：20k", "评分：5"]) assert.ok(first!.note.includes(kept), kept);
  assert.equal(read("Company|Role|updated", "Acme|SWE|2026-03-09").records[0]!.appliedAt, null);
  const two = read("公司|岗位|一面时间|二面时间", "甲公司|开发|3月5日 14:00|3月9日 10:00").records[0]!;
  assert.ok(two.note.includes("二面时间：3月9日 10:00"));
});

test("a city that is part of a name does not make two employers one", () => {
  const compare = (left: string, right: string) => compareCompanies(companyKey(left), companyKey(right));
  for (const [left, right] of [["北京银行", "银行"], ["广州汽车", "汽车"], ["青岛啤酒", "啤酒"]]) assert.equal(compare(left!, right!), "alike", left);
  assert.equal(compare("深圳市腾讯计算机系统有限公司", "深圳市腾讯计算机系统"), "same");
});
