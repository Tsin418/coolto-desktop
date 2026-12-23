import assert from "node:assert/strict";
import test from "node:test";

import { parseSelectedFile, parseSelectedMaterialDocument } from "../src/files/parse-selected-file.js";
import type { SelectedFileContent } from "../src/files/types.js";

const TEXT = "Led growth project, conversion up 35 percent.";
const text = (value: string) => `BT /F1 11 Tf 50 720 Td (${value}) Tj ET`;
/** A 1x1 inline image stretched over the page: what a scanned page looks like to pdf.js. */
const SCAN = "q 612 0 0 792 0 0 cm BI /W 1 /H 1 /CS /G /BPC 8 ID \u0080 EI Q";
/** Text converted to outlines: many curves and no text operators. */
const OUTLINES = Array.from({ length: 40 }, (_, index) =>
  `${50 + index * 8} 700 m ${52 + index * 8} 706 ${54 + index * 8} 706 ${56 + index * 8} 700 c h f`).join("\n");
/** A white background and a header rule, which browsers and Word print on empty pages. */
const DECORATION = "1 1 1 rg 0 0 612 792 re f 0 0 0 RG 50 760 m 560 760 l S";

function pdf(pages: readonly string[]): SelectedFileContent {
  const objects: string[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${pages.map((_, index) => `${4 + index * 2} 0 R`).join(" ")}] /Count ${pages.length} >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ...pages.flatMap((stream, index) => [
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + index * 2} 0 R >>`,
      `<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`,
    ]),
  ];
  let body = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = Buffer.byteLength(body, "latin1");
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = Buffer.byteLength(body, "latin1");
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${
    offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")
  }trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const content = Buffer.from(body, "latin1");
  return { metadata: { id: "file-1", filename: "resume.pdf", type: "pdf", sizeBytes: content.byteLength }, content };
}

test("blank pages before, between or after text pages do not turn a text PDF into a scan", async () => {
  for (const pages of [["", text(TEXT)], ["", "", text(TEXT)], [text(TEXT), ""], [DECORATION, text(TEXT), DECORATION]]) {
    const parsed = await parseSelectedMaterialDocument(pdf(pages), { allowOcr: true });
    assert.equal(parsed.requiresOcr, false);
    assert.deepEqual(parsed.ocrPages, []);
    assert.match(parsed.text, /conversion up 35 percent/u);
    assert.equal((await parseSelectedFile(pdf(pages))).text, parsed.text);
  }
  // Page labels keep the real page numbers.
  const parsed = await parseSelectedMaterialDocument(pdf(["", text(TEXT)]));
  assert.equal(parsed.chunks[0]?.label, "第 2 页");
});

test("a page whose content is an image or outlined text still needs OCR", async () => {
  for (const page of [SCAN, OUTLINES]) {
    const parsed = await parseSelectedMaterialDocument(pdf([text(TEXT), page]), { allowOcr: true });
    assert.equal(parsed.requiresOcr, true);
    assert.deepEqual(parsed.ocrPages, [2]);
    await assert.rejects(parseSelectedMaterialDocument(pdf([text(TEXT), page])), /没有可读取的文字，可能是照片或扫描件/u);
  }
});

test("a PDF without text on any page is still treated as a scan", async () => {
  const parsed = await parseSelectedMaterialDocument(pdf(["", SCAN]), { allowOcr: true });
  assert.deepEqual(parsed.ocrPages, [1, 2]);
  await assert.rejects(parseSelectedMaterialDocument(pdf(["", ""])), /没有可读取的文字，可能是照片或扫描件/u);
});
