import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { deflateRawSync } from "node:zlib";

import { parseSelectedMaterialDocument } from "../src/files/parse-selected-file.js";
import { SelectedFileRegistry } from "../src/files/selected-file-registry.js";
import type { SupportedMaterialFileType } from "../src/files/types.js";

function parse(filename: string, type: SupportedMaterialFileType, content: Buffer) {
  return parseSelectedMaterialDocument(
    { metadata: { id: "attachment-1", filename, type, sizeBytes: content.byteLength }, content },
    { allowOcr: true },
  );
}

/** A PDF whose standard security handler refuses the empty user password. */
function passwordProtectedPdf(): Buffer {
  const zeros = "00".repeat(32);
  return Buffer.from(`%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 100 100]>>endobj
4 0 obj<</Filter/Standard/V 1/R 2/P -4/O<${zeros}>/U<${zeros}>>>endobj
trailer<</Root 1 0 R/Encrypt 4 0 R/ID[<${"00".repeat(16)}><${"00".repeat(16)}>]>>
%%EOF`, "latin1");
}

test("a password-protected PDF says so and what to do", async () => {
  await assert.rejects(parse("简历.pdf", "pdf", passwordProtectedPdf()),
    { message: "“简历.pdf”设有打开密码，无法读取。请另存一份不带密码的文件，再重新选择" });
});

test("a broken PDF or DOCX is named without the parser's own words", async () => {
  await assert.rejects(parse("假.pdf", "pdf", Buffer.from("not a pdf")),
    { message: "“假.pdf”不是有效的 PDF，或文件已损坏" });
  await assert.rejects(parse("坏.docx", "docx", Buffer.from("not a zip")),
    { message: "“坏.docx”不是有效的 DOCX，或文件已损坏" });
});

test("an old Word file or a protected DOCX points to saving it again", async () => {
  const compound = Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(600)]);
  await assert.rejects(parse("旧.docx", "docx", compound), /另存为不带密码的 \.docx/u);
});

/** A .docx with one paragraph for each text; `statedSize` is what its directory claims for the document. */
function docx(paragraphs: string, statedSize?: number): Buffer {
  const relation = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument";
  const parts: Array<[string, string]> = [
    ["_rels/.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      `<Relationship Id="r1" Type="${relation}" Target="word/document.xml"/></Relationships>`],
    ["word/document.xml", '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
      `<w:body>${paragraphs}</w:body></w:document>`],
  ];
  const files: Buffer[] = [], directory: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of parts) {
    const packed = deflateRawSync(text);
    const fields = Buffer.alloc(26);
    fields.writeUInt16LE(20, 0);
    fields.writeUInt16LE(8, 4);
    fields.writeUInt32LE(packed.length, 14);
    fields.writeUInt32LE(statedSize ?? Buffer.byteLength(text), 18);
    fields.writeUInt16LE(name.length, 22);
    const place = Buffer.alloc(14);
    place.writeUInt32LE(offset, 10);
    directory.push(Buffer.from("PK\u0001\u0002\u0014\u0000", "latin1"), fields, place, Buffer.from(name));
    files.push(Buffer.from("PK\u0003\u0004", "latin1"), fields, Buffer.from(name), packed);
    offset += 30 + name.length + packed.length;
  }
  const end = Buffer.alloc(22);
  end.write("PK\u0005\u0006", "latin1");
  end.writeUInt16LE(parts.length, 8);
  end.writeUInt16LE(parts.length, 10);
  end.writeUInt32LE(Buffer.concat(directory).length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...files, ...directory, end]);
}
const paragraph = (text: string) => `<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`;

test("a small DOCX that unpacks to far more than it could need is refused before it is read", async () => {
  assert.equal((await parse("职位.docx", "docx", docx(paragraph("后端工程师")))).text, "后端工程师");
  // Reading 12 MB of paragraphs took over 2 GB of memory; 100 MB, still a 300 KB file, ended the app.
  const large = paragraph("a").repeat(400_000);
  for (const content of [docx(large), docx(large, 100)]) {
    assert.ok(content.length < 100_000);
    await assert.rejects(parse("职位.docx", "docx", content),
      { message: "“职位.docx”展开后的内容太多，请拆分成几份再添加" });
  }
});

// The chat reads pictures too, and its message left them out.
test("a wrong file is told every type that works, pictures included", async () => {
  const directory = await mkdtemp(join(tmpdir(), "coolto-type-"));
  try {
    const path = join(directory, "程序.exe");
    await writeFile(path, "MZ");
    const registry = new SelectedFileRegistry();
    await assert.rejects(registry.registerMaterialPaths([path]), /仅支持 PDF、DOCX、TXT、MD、PNG、JPG$/u);
    await assert.rejects(registry.registerPaths([path]), /仅支持 PDF、DOCX、TXT、MD、PNG、JPG$/u);
    // A picture that comes this way was not read, so the list must not promise it.
    const picture = join(directory, "截图.png");
    await writeFile(picture, "png");
    await assert.rejects(registry.registerPaths([picture]), /仅支持 PDF、DOCX、TXT、MD$/u);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
