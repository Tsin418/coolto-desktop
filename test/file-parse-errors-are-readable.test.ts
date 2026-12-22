import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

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

test("the material library names images among the types it takes; the chat does not", async () => {
  const directory = await mkdtemp(join(tmpdir(), "coolto-type-"));
  try {
    const path = join(directory, "程序.exe");
    await writeFile(path, "MZ");
    const registry = new SelectedFileRegistry();
    await assert.rejects(registry.registerMaterialPaths([path]), /仅支持 PDF、DOCX、TXT、MD、PNG、JPG$/u);
    await assert.rejects(registry.registerPaths([path]), /仅支持 PDF、DOCX、TXT、MD$/u);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
