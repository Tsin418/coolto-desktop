import assert from "node:assert/strict";
import test from "node:test";
import { deflateSync } from "node:zlib";

import { parseSelectedMaterialDocument } from "../src/files/parse-selected-file.js";
import { pdfUnpacksTooLarge } from "../src/files/pdf-size-limit.js";

const MB = 1024 * 1024;
const HELLO = "BT /F1 12 Tf 72 700 Td (Hello) Tj ET\n";

/** A PDF whose pages all show the same content; `extra` is one more stream that no page uses. */
function pdf(content: Buffer, input: { pages?: number; extra?: { dictionary: string; content: Buffer } } = {}): Buffer {
  const pages = input.pages ?? 1;
  const stream = (dictionary: string, body: Buffer) => {
    const packed = deflateSync(body);
    return Buffer.concat([Buffer.from(`<<${dictionary}/Length ${packed.length}/Filter/FlateDecode>>stream\n`),
      packed, Buffer.from("\nendstream")]);
  };
  const objects = [
    Buffer.from("<</Type/Catalog/Pages 2 0 R>>"),
    Buffer.from(`<</Type/Pages/Kids[${Array.from({ length: pages }, (_, i) => `${6 + i} 0 R`).join(" ")}]/Count ${pages}>>`),
    Buffer.from("<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>"),
    stream("", content),
    stream(input.extra?.dictionary ?? "", input.extra?.content ?? Buffer.from(" ")),
    ...Array.from({ length: pages }, () => Buffer.from(
      "<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F1 3 0 R>>>>/Contents 4 0 R>>")),
  ];
  const parts = [Buffer.from("%PDF-1.4\n")];
  const offsets: number[] = [];
  let length = parts[0]!.length;
  objects.forEach((object, index) => {
    const part = Buffer.concat([Buffer.from(`${index + 1} 0 obj\n`), object, Buffer.from("\nendobj\n")]);
    offsets.push(length);
    length += part.length;
    parts.push(part);
  });
  parts.push(Buffer.from(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${
    offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")
  }trailer<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${length}\n%%EOF`));
  return Buffer.concat(parts);
}

const read = (content: Buffer) => parseSelectedMaterialDocument({
  metadata: { id: "f-1", filename: "简历.pdf", type: "pdf", sizeBytes: content.length } as never, content,
});

test("a small PDF that unpacks to 200 MB is refused at once, in words for the user", async () => {
  const content = pdf(Buffer.concat([Buffer.from(HELLO), Buffer.alloc(200 * MB, "0 0 m 1 1 l S\n")]));
  assert.ok(content.length < MB);
  const started = Date.now();
  await assert.rejects(read(content), /“简历\.pdf”展开后的内容太多，请拆分成几份再添加/u);
  assert.ok(Date.now() - started < 2_000, "nothing of it was read");
});

test("a detailed drawing, a large picture and a complete font are not too much", async () => {
  assert.equal((await read(pdf(Buffer.concat([Buffer.from(HELLO), Buffer.alloc(4 * MB, "0 0 m 1 1 l S\n")])))).text, "Hello");
  for (const dictionary of ["/Type/XObject/Subtype /Image/Width 9000/Height 9000", "/Length1 62914560"]) {
    const content = pdf(Buffer.from(HELLO), { extra: { dictionary, content: Buffer.alloc(60 * MB) } });
    assert.equal(pdfUnpacksTooLarge(content), false, dictionary);
    assert.equal((await read(content)).text, "Hello");
  }
});

test("reading stops at the page that goes past the text limit", async () => {
  const page = `BT /F1 1 Tf 10 830 Td ${`(${"abcdefghij ".repeat(40)}) Tj 0 -8 Td `.repeat(100)} ET`;
  const one = await read(pdf(Buffer.from(page)));
  assert.ok(one.charCount >= 20_000);
  await assert.rejects(read(pdf(Buffer.from(page), { pages: 50 })), /材料文本超过 180,000 字符/u);
});

test("damaged packed content is left for the reader to judge", () => {
  const content = pdf(Buffer.from(HELLO));
  content.fill(0xff, content.indexOf("stream\n") + 9, content.indexOf("endstream") - 1);
  assert.equal(pdfUnpacksTooLarge(content), false);
});
