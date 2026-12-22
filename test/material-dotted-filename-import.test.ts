import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { SelectedFileRegistry } from "../src/files/selected-file-registry.js";
import { MaterialExportService } from "../src/material/material-export.js";
import { RegistryMaterialFileBoundary } from "../src/material/material-file-boundary.js";
import { toMaterialReference } from "../src/material/material-identity.js";
import { MaterialImportService } from "../src/material/material-import-service.js";
import { normalizeMaterialAsset } from "../src/material/material-normalizer.js";
import { MemoryMaterialRepository } from "../src/material/material-repository.js";

async function importNamed(name: string, title?: string) {
  const work = await mkdtemp(join(tmpdir(), "coolto-material-dotted-"));
  try {
    await writeFile(join(work, name), `${name}：负责增长项目，转化率提升 35%。`);
    const repository = new MemoryMaterialRepository("owner-1");
    const files = new RegistryMaterialFileBoundary(new SelectedFileRegistry());
    const [file] = await files.registerPaths([join(work, name)]);
    const result = await new MaterialImportService(files, repository)
      .import({ fileId: file!.id, ownerId: "owner-1", title: title ?? file!.filename });
    return { repository, result };
  } finally {
    await rm(work, { recursive: true, force: true, maxRetries: 5 });
  }
}

// A local file's own name with a dot in its base name ("resume.v2") read as a host name, and
// words such as Token/Session/Auth read as secrets, so these files could never be imported.
const NAMES: Array<[string, string]> = [
  ["resume.v2.pdf.txt", "resume.v2.pdf"],
  ["张三.简历.txt", "张三.简历"],
  ["John.Doe.CV.md", "John.Doe.CV"],
  ["Session Notes.txt", "Session Notes"],
  ["API_Token_设计.md", "API_Token_设计"],
  ["OAuth.接入复盘.txt", "OAuth.接入复盘"],
  // The last word is also a web TLD, but no address is written like this.
  ["Neural.Net.txt", "Neural.Net"],
  ["ASP.NET 项目.md", "ASP.NET 项目"],
  ["John.Doe.Resume.CN.txt", "John.Doe.Resume.CN"],
  ["简历.cn.txt", "简历.cn"],
];

for (const [name, title] of NAMES) {
  test(`a file named ${name} imports with its own name`, async () => {
    const { repository, result } = await importNamed(name);
    assert.equal(result.duplicate, false);
    assert.equal(result.record.asset.metadata.title, title);
    assert.equal(result.record.asset.metadata.originalFilename, name);
    // The stored asset must stay usable downstream: references, re-normalization, export/restore.
    assert.equal(toMaterialReference(result.record.asset).materialId, result.record.asset.identity.materialId);
    assert.deepEqual(normalizeMaterialAsset(structuredClone(result.record.asset)), result.record.asset);
    const target = new MemoryMaterialRepository("owner-1");
    const payload = await new MaterialExportService(repository).encode("owner-1");
    assert.equal(await new MaterialExportService(target).restore("owner-1", payload), 1);
  });
}

test("a title the user typed does not have to rescue a dotted original filename", async () => {
  const { result } = await importNamed("resume.v2.txt", "我的简历");
  assert.equal(result.record.asset.metadata.title, "我的简历");
  assert.equal(result.record.asset.metadata.originalFilename, "resume.v2.txt");
});

test("a file name that is itself a web address imports with a neutral title instead of failing", async () => {
  for (const name of ["example.com.txt", "my-site.example.net.md", "www.Example.io.txt", "Www.示例.txt"]) {
    const { result } = await importNamed(name);
    assert.equal(result.duplicate, false);
    assert.equal(result.record.asset.metadata.title, "本地材料", name);
    assert.equal(result.record.asset.metadata.originalFilename, null, name);
  }
});

test("free-text fields keep their address and secret checks", () => {
  const asset = {
    schema: "material.asset", version: 1,
    identity: { materialId: "mat_01", ownerId: "owner_01", contentHash: "A".repeat(64), contentVersion: 1 },
    metadata: { title: "Quarterly", mediaKind: "pdf", sourceKind: "user_upload", sourceLabel: null, originalFilename: "resume.v2.pdf", capturedAt: "2026-09-08T00:00:00.000Z" },
    processing: { status: "completed", ocr: null },
  };
  assert.throws(() => normalizeMaterialAsset({ ...asset, metadata: { ...asset.metadata, title: "see example.com" } }), /title/u);
  assert.throws(() => normalizeMaterialAsset({ ...asset, metadata: { ...asset.metadata, sourceLabel: "Session token=abc" } }), /sourceLabel/u);
  assert.throws(() => normalizeMaterialAsset({ ...asset, metadata: { ...asset.metadata, originalFilename: "a\u0007b.pdf" } }), /originalFilename/u);
});
