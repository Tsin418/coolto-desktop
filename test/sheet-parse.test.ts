import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import test from "node:test";

import { readTable } from "../src/tracker/sheet/columns.js";
import { parseSheetMoment } from "../src/tracker/sheet/dates.js";
import { guardCell, parseDelimited, toCsv, unguardCell } from "../src/tracker/sheet/delimited.js";
import { planRows } from "../src/tracker/sheet/plan.js";
import { PASTE_INSTEAD, readSheetFile } from "../src/tracker/sheet/read-file.js";
import { interviewKind, sheetMethod, sheetStatus } from "../src/tracker/sheet/words.js";

const NOW = new Date(2026, 11, 25, 12);
const day = (text: string, when?: "past" | "interview") => {
  const found = parseSheetMoment(text, NOW, when);
  if (!found) return undefined;
  const clock = found.time ? ` ${found.time.hour}:${String(found.time.minute).padStart(2, "0")}` : "";
  return `${found.year}-${found.month}-${found.day}${clock}${found.guessedYear ? " ?" : ""}`;
};

test("cells copied from a spreadsheet keep their line breaks, quotes and commas", () => {
  assert.deepEqual(parseDelimited("公司\t备注\r\n甲\t\"第一行\n第二行 \"\"引号\"\"\"\r\n乙\t5\" 屏幕\r\n\r\n丙\t\"没有收尾\r\n"), [
    ["公司", "备注"], ["甲", "第一行\n第二行 \"引号\""], ["乙", "5\" 屏幕"], ["丙", "\"没有收尾"],
  ]);
  assert.deepEqual(parseDelimited("a,b\n\"x,y\",\"z\"\"\""), [["a", "b"], ["x,y", "z\""]]);
  assert.deepEqual(parseDelimited("公司；x;岗位\n甲;y;乙")[1], ["甲", "y", "乙"]);
  assert.deepEqual(parseDelimited("| 公司 | 岗位 |\n| --- | --- |\n| 甲 | 后端 |\n"), [["公司", "岗位"], ["甲", "后端"]]);
});

test("a CSV is read as UTF-8, with or without its mark, UTF-16 or GBK", async () => {
  const rows = [["公司", "岗位"], ["星河", "后端"]];
  const utf8 = Buffer.from("公司,岗位\r\n星河,后端\r\n");
  const gbk = Buffer.from("b9abcbbe2cb8dacebb0d0ad0c7bad32cbaf3b6cb0d0a", "hex");
  const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from("公司\t岗位\r\n星河\t后端\r\n", "utf16le")]);
  for (const bytes of [utf8, Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), utf8]), gbk, utf16]) {
    assert.deepEqual(await readSheetFile("a.csv", new Uint8Array(bytes)), rows);
  }
});

/** A zip the way a workbook is packed. */
function zip(parts: Record<string, string>): Uint8Array {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(parts)) {
    const data = deflateRawSync(Buffer.from(text));
    const head = (size: number, signature: number) => {
      const buffer = Buffer.alloc(size);
      buffer.writeUInt32LE(signature, 0);
      return buffer;
    };
    const local = head(30, 0x04034b50);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt16LE(Buffer.byteLength(name), 26);
    const entry = head(46, 0x02014b50);
    entry.writeUInt16LE(8, 10);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt16LE(Buffer.byteLength(name), 28);
    entry.writeUInt32LE(offset, 42);
    locals.push(local, Buffer.from(name), data);
    central.push(entry, Buffer.from(name));
    offset += 30 + Buffer.byteLength(name) + data.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(parts).length, 10);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, directory, end]));
}

const workbook = (sheet: string) => zip({
  "xl/workbook.xml": "<workbook><sheets><sheet name=\"投递\" sheetId=\"1\" r:id=\"rId3\"/></sheets></workbook>",
  "xl/_rels/workbook.xml.rels": "<Relationships><Relationship Id=\"rId3\" Target=\"worksheets/sheet7.xml\"/></Relationships>",
  "xl/sharedStrings.xml": "<sst><si><t>公司</t></si><si><t>投递日期</t></si><si><r><t>星河</t></r><r><t>&amp;科技</t></r></si></sst>",
  "xl/styles.xml": "<styleSheet><cellXfs><xf numFmtId=\"0\"/><xf numFmtId=\"14\"/></cellXfs></styleSheet>",
  "xl/worksheets/sheet7.xml": sheet,
});

test("the first sheet of an xlsx file is read, dates as dates", async () => {
  const sheet = "<worksheet><sheetData><row r=\"1\"><c r=\"A1\" t=\"s\"><v>0</v></c><c r=\"B1\" t=\"s\"><v>1</v></c></row>" +
    "<row r=\"2\"><c r=\"A2\" t=\"s\"><v>2</v></c><c r=\"B2\" s=\"1\"><v>46086</v></c><c r=\"D2\" t=\"inlineStr\"><is><t>备注</t></is></c></row>" +
    "<row r=\"3\"/></sheetData></worksheet>";
  assert.deepEqual(await readSheetFile("投递.xlsx", workbook(sheet)), [["公司", "投递日期"], ["星河&科技", "2026-03-05", "", "备注"]]);
});

test("a workbook that unpacks too large, or an older format, is left to copying", async () => {
  const bomb = workbook(`<worksheet>${" ".repeat(30 * 1024 * 1024)}</worksheet>`);
  assert.ok(bomb.length < 100_000);
  await assert.rejects(readSheetFile("a.xlsx", bomb), { message: PASTE_INSTEAD });
  await assert.rejects(readSheetFile("a.xls", new Uint8Array([0xd0, 0xcf, 0x11, 0xe0])), { message: PASTE_INSTEAD });
  await assert.rejects(readSheetFile("a.xlsx", new Uint8Array([0x50, 0x4b, 3, 4, 0])), { message: PASTE_INSTEAD });
  await assert.rejects(readSheetFile("a.csv", new Uint8Array(6 * 1024 * 1024)), /5 MB/u);
});

test("common ways of writing a date are read; a missing year is the last time it passed", () => {
  for (const text of ["2026-03-05", "2026/3/5", "2026.3.5", "2026年3月5日", "20260305", "3/5/2026", "3/5/26", "26/3/5",
    "Mar 5, 2026", "5 March 2026", "46086"]) assert.equal(day(text), "2026-3-5", text);
  assert.equal(day("3月5日"), "2026-3-5 ?");
  assert.equal(day("12.28"), "2025-12-28 ?");
  assert.equal(day("昨天"), "2026-12-24");
  assert.equal(day("2026-03-05 14:30"), "2026-3-5 14:30");
  assert.equal(day("3月8日 下午2点半"), "2026-3-8 14:30 ?");
  assert.equal(day("2026/3/8 2:00 PM"), "2026-3-8 14:00");
  assert.equal(day("12月28日（周一）10:00-11:00", "interview"), "2026-12-28 10:00 ?");
  assert.equal(day("1月4日 9点", "interview"), "2027-1-4 9:00 ?");
  for (const text of ["", "2026-02-30", "待定", "3.5k-5k 薪资面议很高很高", "13/13"]) assert.equal(day(text), undefined, text);
});

test("the words people use for a status or a channel are understood", () => {
  const cases: Array<[string, string]> = [
    ["已投", "applied"], ["简历筛选中", "screening"], ["泡池子", "screening"], ["笔试", "screening"], ["一面", "interviewing"],
    ["二面", "interviewing"], ["HR 面", "interviewing"], ["挂了", "rejected"], ["已拒", "rejected"], ["一面挂", "rejected"],
    ["感谢信", "rejected"], ["offer", "offer"], ["已拒 offer", "offer"], ["OC", "offer"], ["没消息", "no_response"],
    ["筛选沟通", "screening"], ["已拒绝", "rejected"], ["无回应", "no_response"], ["Interview", "interviewing"],
  ];
  for (const [text, status] of cases) assert.equal(sheetStatus(text)?.status, status, text);
  assert.equal(sheetStatus("待投")?.notApplied, true);
  assert.equal(sheetStatus("蓝色"), undefined);
  assert.deepEqual(interviewKind("二面"), { type: "other", round: 2 });
  assert.deepEqual(interviewKind("HR面"), { type: "hr", round: 1 });
  assert.deepEqual(["内推", "官网", "BOSS直聘", "邮箱投递", "校园招聘会", "Referral", "朋友圈"].map(sheetMethod),
    ["referral", "form_fill", "platform_chat", "email_fill", "offline", "referral", undefined]);
});

test("columns are told by their Chinese or English headings", () => {
  const table = readTable(parseDelimited("企业名称\t职位\t投递时间\t当前进度\t投递渠道\t网申链接\tBase\tHR联系方式\t推荐码\t一面时间\t备注\t薪资\n甲\t乙"), NOW);
  assert.deepEqual(table.columns, ["company", "role", "appliedAt", "status", "channel", "link", "location", "contact", "referralCode", "interviewAt", "note", "salary"]);
  assert.deepEqual(readTable([["Company", "Title", "Applied Date", "Status"]], NOW).columns, ["company", "role", "appliedAt", "status"]);
});

test("a table without headings is guessed from its cells", () => {
  const table = readTable(parseDelimited([
    "星河科技\t后端开发工程师\t2026/3/5\t一面\t上海\thttps://a.example/1\t内推",
    "云帆信息技术有限公司\t产品经理\t3月9日\t已投\t北京\thttps://a.example/2\t官网",
  ].join("\n")), NOW);
  assert.deepEqual(table.columns, ["company", "role", "appliedAt", "status", "location", "link", "channel"]);
  assert.equal(table.rows.length, 2);
});

test("each row says what it would save and what to look at", () => {
  const columns = ["company", "role", "appliedAt", "status", "channel", "location", "interviewAt", "note", "link"] as const;
  const rows = planRows([
    ["星河科技", "后端", "3月5日", "二面", "朋友圈", "上海", "3月20日 14:00", "人很好", "www.a.example/j"],
    ["星河科技", "后端", "2026-03-05", "", "", "", "", "", "不是链接"],
    ["星河", "测试", "某天", "蓝色", "", "", "4月1日", "-", ""],
    ["云帆", "产品经理", "", "已投", "", "", "", "", ""],
    ["", "设计", "", "", "", "", "", "", ""],
    ["青山", "运营", "", "待投", "", "", "", "", ""],
  ], columns, [{ companyName: "云帆有限公司", roleName: "产品经理" }], NOW);
  const [first, again, odd, saved, nameless, unsent] = rows;
  assert.deepEqual(first!.problems, ["guessed_year"]);
  assert.equal(first!.record.status, "interviewing");
  assert.equal(first!.record.deliveryMethod, "other");
  assert.equal(first!.record.targetUrl, "https://www.a.example/j");
  assert.equal(first!.record.interview?.round, 2);
  assert.equal(first!.record.note, "地点：上海\n原状态：二面\n渠道：朋友圈\n人很好");
  assert.deepEqual(again!.problems, ["duplicate_in_table"]);
  assert.match(again!.record.note, /链接：不是链接/u);
  assert.deepEqual(odd!.problems, ["bad_date", "unknown_status", "interview_without_time", "guessed_year"].filter((item) => odd!.problems.includes(item as never)));
  assert.equal(odd!.chosen, true);
  assert.equal(odd!.record.note, "投递日期：某天\n原状态：蓝色\n面试时间：4月1日");
  assert.deepEqual(saved!.problems, ["duplicate_saved"]);
  assert.deepEqual(nameless!.problems, ["missing_company"]);
  assert.equal(nameless!.savable, false);
  assert.deepEqual(unsent!.problems, ["not_applied"]);
  assert.deepEqual(rows.map((row) => row.chosen), [true, false, true, false, false, false]);
});

test("a cell that a spreadsheet would run as a formula is stored as text and comes back as written", () => {
  const cells = ["=1+1", "+86 138", "-x", "@sum", "'=kept", "'quoted'", "普通", "a,b\n\"c\""];
  for (const cell of cells) assert.equal(unguardCell(guardCell(cell)), cell, cell);
  for (const cell of cells.slice(0, 5)) assert.match(guardCell(cell), /^'/u);
  const [row] = parseDelimited(toCsv([cells]));
  assert.deepEqual(row!.map(unguardCell), cells);
});

test("a tab inside a cell of an exported file does not turn it into a tab separated table", () => {
  const rows = [["公司", "岗位", "备注"], ["星河", "后端", "面试官\t王工"]];
  assert.deepEqual(parseDelimited(toCsv(rows)), rows);
});

test("a cell that is too long is not cut in the middle of an emoji", () => {
  const long = (length: number) => `${"长".repeat(length - 1)}🚀尾`;
  const text = `公司\t岗位\t联系人\t备注\n${long(200)}\t${long(200)}\t${long(200)}\t${long(4_000)}`;
  const table = readTable(parseDelimited(text), NOW);
  const [{ record }] = planRows(table.rows, table.columns, [], NOW) as [ReturnType<typeof planRows>[number]];
  for (const value of [record.companyName, record.roleName, record.contact!, record.note]) {
    assert.equal(value.isWellFormed(), true, value.slice(-4));
  }
});
