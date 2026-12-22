import assert from "node:assert/strict";
import test from "node:test";

import { ocrTextFromTsv } from "../src/material/material-ocr-text.js";

type Word = [text: string, left: number, width: number];

/** Rows as the engine writes them: page, block, paragraph, line, word, box, confidence, text. */
function tsv(paragraphs: Word[][][]): string {
  const rows = ["level\tpage\tblock\tpar\tline\tword\tleft\ttop\twidth\theight\tconf\ttext", "1\t1\t0\t0\t0\t0\t0\t0\t1654\t2339\t-1\t"];
  paragraphs.forEach((lines, par) => lines.forEach((words, line) => {
    rows.push(`4\t1\t1\t${par + 1}\t${line + 1}\t0\t0\t0\t900\t43\t-1\t`);
    words.forEach(([text, left, width], word) => rows.push(
      `5\t1\t1\t${par + 1}\t${line + 1}\t${word + 1}\t${left}\t100\t${width}\t43\t96.1\t${text}`));
  }));
  return `${rows.join("\n")}\n`;
}

// The engine returns every Chinese character as a word of its own: "负 责 订 单 中 台".
test("Chinese text is read without a space after every character", () => {
  assert.equal(ocrTextFromTsv(tsv([
    [[["工", 121, 56], ["作", 182, 42], ["经", 229, 22], ["历", 268, 27]]],
    [
      [["负", 121, 66], ["责", 209, 18], ["1", 240, 4], ["个", 260, 40], ["Go", 310, 57], ["服", 380, 40], ["务", 425, 40], [",", 470, 5], ["核", 480, 30], ["心", 515, 30]],
      [["从", 121, 40], ["820ms", 170, 100], ["降", 280, 40], ["至", 325, 40], ["210ms。", 370, 99]],
    ],
  ])), "工作经历\n\n负责 1 个 Go 服务, 核心\n从 820ms 降至 210ms。");
});

test("a wide gap still separates two columns or a name from what follows it", () => {
  assert.equal(ocrTextFromTsv(tsv([[[["张", 100, 40], ["三", 145, 40], ["男", 300, 40]]]])), "张三 男");
});

test("brackets stay with the words they enclose, and English keeps its spaces", () => {
  assert.equal(ocrTextFromTsv(tsv([[
    [["电", 100, 40], ["商", 145, 40], ["(", 190, 10], ["虚", 205, 40], ["构", 250, 40], [")", 295, 10], ["后", 330, 40], ["端", 375, 40]],
    [["Built", 100, 90], ["a", 200, 20], ["payment", 230, 120], ["gateway", 360, 120]],
  ]])), "电商(虚构) 后端\nBuilt a payment gateway");
});

test("without words there is no text", () => {
  assert.equal(ocrTextFromTsv(tsv([])), "");
  assert.equal(ocrTextFromTsv(undefined), "");
});
