import assert from "node:assert/strict";
import test from "node:test";

import { chunkMaterialText } from "../src/files/parse-selected-file.js";

const LIMIT = 6_000;
// A long block with single newlines only (typical of web innerText / PDF layout text).
const LINE = "负责数据平台建设与维护工作\n";

function longText(insertAt: number, needle: string): string {
  const filler = LINE.repeat(1_000);
  return `${filler.slice(0, insertAt)}${needle}${filler.slice(insertAt, 12_000)}`;
}

function joined(text: string): string {
  return chunkMaterialText("网页正文", text).map((chunk) => chunk.text).join("");
}

test("a number is never cut in half by chunking", () => {
  const text = longText(LIMIT - 12, "营收增长 12,345,678 元");
  const chunks = chunkMaterialText("网页正文", text);
  assert.ok(chunks.length > 1);
  assert.ok(chunks.some((chunk) => chunk.text.includes("12,345,678")));
  assert.ok(chunks.every((chunk) => chunk.text.length <= LIMIT));
  assert.equal(joined(text), text.trim());
});

test("a long paragraph is cut at the last line or sentence break", () => {
  const text = longText(0, "");
  const [first] = chunkMaterialText("网页正文", text);
  assert.ok(first!.text.endsWith("\n"), "first chunk ends on a line break");
  const sentences = "这是一个完整的句子。".repeat(1_000);
  const [sentence] = chunkMaterialText("网页正文", sentences);
  assert.ok(sentence!.text.endsWith("。"));
});

test("without breaks the cut falls back to whitespace outside numbers", () => {
  const text = Array.from({ length: 1_500 }, (_, index) => `w${index} 1,234.56`).join(" ");
  const chunks = chunkMaterialText("网页正文", text);
  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((chunk) => chunk.text.length <= LIMIT));
  // "." inside 1,234.56 is not a sentence break, so every cut lands on a space.
  for (const chunk of chunks.slice(0, -1)) assert.ok(chunk.text.endsWith(" "), chunk.text.slice(-12));
  assert.equal(joined(text), text);
});

test("chunking never splits a surrogate pair", () => {
  for (const insertAt of [LIMIT - 1, LIMIT - 2, LIMIT]) {
    const chunks = chunkMaterialText("网页正文", longText(insertAt, "🚀"));
    for (const chunk of chunks) assert.equal(chunk.text.isWellFormed(), true);
  }
  const emoji = "🚀".repeat(LIMIT);
  const chunks = chunkMaterialText("网页正文", emoji);
  assert.ok(chunks.every((chunk) => chunk.text.isWellFormed() && chunk.text.length <= LIMIT));
  assert.equal(chunks.map((chunk) => chunk.text).join(""), emoji);
});

test("text with no safe boundary still makes progress", () => {
  const digits = "1".repeat(LIMIT * 2 + 7);
  const chunks = chunkMaterialText("网页正文", digits);
  assert.equal(chunks.length, 3);
  assert.equal(chunks.map((chunk) => chunk.text).join(""), digits);
});
