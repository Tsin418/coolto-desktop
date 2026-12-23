import assert from "node:assert/strict";
import test from "node:test";
import { crc32, deflateRawSync } from "node:zlib";

import { parseSelectedFile } from "../src/files/parse-selected-file.js";

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const p = (inner: string) => `<w:p><w:r>${inner}</w:r></w:p>`;
const t = (value: string) => `<w:t xml:space="preserve">${value}</w:t>`;
const cell = (inner: string) => `<w:tc>${inner}</w:tc>`;

function zip(parts: Record<string, string>): Buffer {
  const files: Buffer[] = [];
  const directory: Buffer[] = [];
  let at = 0;
  for (const [name, xml] of Object.entries(parts)) {
    const [raw, title] = [Buffer.from(xml), Buffer.from(name)];
    const packed = deflateRawSync(raw);
    const head = Buffer.alloc(26);
    head.writeUInt16LE(20, 0); head.writeUInt16LE(8, 4); head.writeUInt32LE(crc32(raw), 10);
    head.writeUInt32LE(packed.length, 14); head.writeUInt32LE(raw.length, 18); head.writeUInt16LE(title.length, 22);
    files.push(Buffer.from("PK\u0003\u0004", "latin1"), head, title, packed);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(at, 10);
    directory.push(Buffer.from("PK\u0001\u0002", "latin1"), Buffer.from([20, 0]), head, tail, title);
    at += 30 + title.length + packed.length;
  }
  const count = Object.keys(parts).length;
  const end = Buffer.alloc(18);
  end.writeUInt16LE(count, 4); end.writeUInt16LE(count, 6);
  end.writeUInt32LE(Buffer.concat(directory).length, 8); end.writeUInt32LE(at, 12);
  return Buffer.concat([...files, ...directory, Buffer.from("PK\u0005\u0006", "latin1"), end]);
}

async function read(body: string, around: Record<string, string> = {}): Promise<string> {
  const content = zip({
    "[Content_Types].xml": '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    "_rels/.rels": '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    "word/document.xml": `<w:document ${W}><w:body>${body}</w:body></w:document>`,
    ...Object.fromEntries(Object.entries(around).map(([name, xml]) => [`word/${name}.xml`, `<w:hdr ${W}>${xml}</w:hdr>`])),
  });
  return (await parseSelectedFile({ metadata: { id: "a", filename: "简历.docx", type: "docx", sizeBytes: content.length }, content })).text;
}

// Many Word resumes keep the name and the phone number in the page header; they were lost silently.
test("the page header and footer of a resume are read, page numbers are not", async () => {
  assert.equal(await read(p(t("工作经历")), {
    header1: p(t("沈知夏")) + p(t("138-0000-0000 | R&amp;D")), header2: p(t("沈知夏")),
    footer1: p(t("第 ") + t("1") + t(" 页")), footer2: p(t("作品集 folio.example.test")),
  }), "沈知夏\n\n138-0000-0000 | R&D\n\n工作经历\n\n作品集 folio.example.test");
  assert.equal(await read(p(t("沈知夏 简历")), { header1: p(t("沈知夏")) }), "沈知夏 简历", "nothing is doubled");
});

test("a line break in a paragraph keeps two lines apart", async () => {
  assert.equal(await read(p(`${t("Data Analyst")}<w:br/>${t("Reporting team")}`)), "Data Analyst\nReporting team");
});

test("a row of labels and values is one line, a page laid out as a table is read by column", async () => {
  assert.equal(await read(`<w:tbl><w:tr>${["姓名", "沈知夏", "电话", "13800000000"].map((value) => cell(p(t(value)))).join("")}</w:tr></w:tbl>`),
    "姓名\t沈知夏\t电话\t13800000000");
  assert.equal(await read(`<w:tbl><w:tr>${cell(p(t("技能")) + p(t("SQL")))}${cell(p(t("工作经历")) + p(t("青禾科技")))}</w:tr></w:tbl>`),
    "技能\n\nSQL\n\n工作经历\n\n青禾科技");
});

// 200 blanks between a year and a word took five seconds, 400 took more than a minute.
test("a header lined up with blanks, or without its closing tags, is read at once", async () => {
  const started = performance.now();
  assert.match(await read(p(t("工作经历")), { header1: p(t(`2024${" ".repeat(400)}个人简历`)) }), /^2024 +个人简历\n\n工作经历$/u);
  await read(p(t("工作经历")), { header1: "<mc:Fallback>".repeat(60_000), footer1: "<w:t ".repeat(60_000) });
  const took = performance.now() - started;
  assert.ok(took < 3000, `${took.toFixed(0)} ms`);
});

test("a text box in the header is read once", async () => {
  const box = (name: string) => `<mc:${name}><w:p><w:r>${t("沈知夏")}</w:r></w:p></mc:${name}>`;
  assert.equal(await read(p(t("工作经历")), { header1: `${box("Choice")}${box("Fallback")}${p(t("上海"))}` }), "沈知夏\n\n上海\n\n工作经历");
});
