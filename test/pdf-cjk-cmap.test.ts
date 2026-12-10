import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { join, sep } from "node:path";
import test from "node:test";

import { parseSelectedFile } from "../src/files/parse-selected-file.js";
import { directoryUrl, pdfjsDataOptions } from "../src/files/pdfjs-data-paths.js";

/** 中文非嵌入字体（STSong-Light + UniGB-UCS2-H），文字为 UCS-2 码点。 */
function nonEmbeddedChinesePdf(text: string): Buffer {
  const hex = [...text].map((char) => char.codePointAt(0)!.toString(16).padStart(4, "0")).join("");
  const stream = `BT /F1 14 Tf 50 720 Td <${hex}> Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [4 0 R] /Count 1 >>",
    "<< /Type /Font /Subtype /Type0 /BaseFont /STSong-Light /Encoding /UniGB-UCS2-H /DescendantFonts [6 0 R] >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>",
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /CIDFontType0 /BaseFont /STSong-Light " +
      "/CIDSystemInfo << /Registry (Adobe) /Ordering (GB1) /Supplement 4 >> /FontDescriptor 7 0 R >>",
    "<< /Type /FontDescriptor /FontName /STSong-Light /Flags 6 /FontBBox [0 -200 1000 900] " +
      "/ItalicAngle 0 /Ascent 880 /Descent -120 /CapHeight 880 /StemV 93 >>",
  ];
  let body = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(body));
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const rows = offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  return Buffer.from(`${body}xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${rows}` +
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${Buffer.byteLength(body)}\n%%EOF\n`);
}

test("PDF text in a non-embedded Chinese font is extracted instead of being treated as a scan", async () => {
  const content = nonEmbeddedChinesePdf("中文引擎测试");
  const parsed = await parseSelectedFile({
    metadata: { id: "file-1", filename: "简历.pdf", type: "pdf", sizeBytes: content.byteLength },
    content,
  });
  assert.match(parsed.text, /中文引擎测试/u);
});

test("pdf.js data directories end with a forward slash on every platform", () => {
  const options = pdfjsDataOptions((id) => createRequire(import.meta.url).resolve(id));
  for (const url of [options.cMapUrl, options.standardFontDataUrl]) {
    assert.ok(url.endsWith("/"));
    assert.ok(!url.includes("\\"));
    assert.ok(existsSync(url));
  }
  assert.ok(existsSync(join(options.cMapUrl, "UniGB-UCS2-H.bcmap")));
  assert.equal(directoryUrl(`${join("Coolto", "resources", "cmaps")}${sep}`), "Coolto/resources/cmaps/");
});
