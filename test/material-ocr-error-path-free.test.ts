import assert from "node:assert/strict";
import test from "node:test";

import { deriveMaterialId, hashMaterialBytes } from "../src/material/material-identity.js";
import { MaterialExportService } from "../src/material/material-export.js";
import { MaterialOcrService, type MaterialOcrResult } from "../src/material/material-ocr-service.js";
import { MemoryMaterialRepository, type MaterialStoredRecord } from "../src/material/material-repository.js";
import { MaterialViewService } from "../src/material/material-view.js";

const PATH_ERROR = "ENOENT: no such file or directory, stat 'C:\\Users\\alice\\AppData\\Local\\Programs\\Coolto\\resources\\material-ocr\\eng.traineddata'";

function queuedPng(ownerId: string, seed: number): MaterialStoredRecord {
  const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, seed]);
  const contentHash = hashMaterialBytes(bytes);
  return {
    asset: {
      schema: "material.asset", version: 1,
      identity: { materialId: deriveMaterialId(ownerId, contentHash), ownerId, contentHash, contentVersion: 1 },
      metadata: { title: `扫描件 ${seed}`, mediaKind: "png", sourceKind: "user_upload", sourceLabel: null, originalFilename: `scan${seed}.png`, capturedAt: "2026-01-02T03:04:05.000Z" },
      processing: { status: "unprocessed", ocr: null },
    },
    lifecycleStatus: "queued", classification: "unclassified", bytes, parsedText: null, parsedChunks: [],
    ocrText: null, ocrSegments: [], relations: [], lastError: null,
  };
}

function failingWorker(message: string) {
  return {
    async process(): Promise<MaterialOcrResult> { throw new Error(message); },
    async cancel() {}, async close() {},
  };
}

// The raw OCR error (which can carry an absolute path) was stored as lastError, shown in the
// renderer, written into the export, and then made restore reject the whole package.
test("an OCR failure stores a path-free message and the library export still restores", async () => {
  const repository = new MemoryMaterialRepository("owner-a");
  const good = queuedPng("owner-a", 1);
  const bad = queuedPng("owner-a", 2);
  await repository.saveMany([good, bad]);
  await assert.rejects(new MaterialOcrService(repository, failingWorker(PATH_ERROR)).process(bad.asset.identity.materialId));
  const stored = await repository.get(bad.asset.identity.materialId);
  assert.equal(stored?.lifecycleStatus, "failed");
  assert.ok(stored?.lastError);
  assert.doesNotMatch(stored.lastError, /alice|[\\/]|traineddata/u);
  const view = await new MaterialViewService(repository).get(bad.asset.identity.materialId);
  assert.equal(view?.lastError, stored.lastError);
  const payload = await new MaterialExportService(repository).encode("owner-a");
  assert.equal(payload.toString("utf8").includes("alice"), false, "export carries the user path");
  assert.equal(await new MaterialExportService(new MemoryMaterialRepository("owner-a")).restore("owner-a", payload), 2);
});

test("a short host message without a path is kept so the user sees why OCR failed", async () => {
  const repository = new MemoryMaterialRepository("owner-a");
  const record = queuedPng("owner-a", 3);
  await repository.save(record);
  await assert.rejects(new MaterialOcrService(repository, failingWorker("OCR 页数超过 50 页上限")).process(record.asset.identity.materialId));
  assert.equal((await repository.get(record.asset.identity.materialId))?.lastError, "OCR 页数超过 50 页上限");
});

test("an export already carrying a path in one error restores, with that error reset", async () => {
  const repository = new MemoryMaterialRepository("owner-a");
  const good = queuedPng("owner-a", 4);
  const bad = { ...queuedPng("owner-a", 5), lifecycleStatus: "failed" as const };
  bad.asset = { ...bad.asset, processing: { status: "failed", ocr: null } };
  await repository.saveMany([good, bad]);
  const decoded = JSON.parse((await new MaterialExportService(repository).encode("owner-a")).toString("utf8")) as { records: Array<{ lastError: string | null; asset: { identity: { materialId: string } } }> };
  for (const entry of decoded.records) if (entry.asset.identity.materialId === bad.asset.identity.materialId) entry.lastError = PATH_ERROR;
  const target = new MemoryMaterialRepository("owner-a");
  assert.equal(await new MaterialExportService(target).restore("owner-a", Buffer.from(JSON.stringify(decoded))), 2);
  const restored = await target.get(bad.asset.identity.materialId);
  assert.equal(restored?.lifecycleStatus, "failed");
  assert.ok(restored?.lastError);
  assert.doesNotMatch(restored.lastError, /alice|[\\/]/u);
});

test("a path error stored by an older version is not shown to the renderer or exported", async () => {
  const repository = new MemoryMaterialRepository("owner-a");
  const old = { ...queuedPng("owner-a", 6), lifecycleStatus: "failed" as const, lastError: PATH_ERROR };
  old.asset = { ...old.asset, processing: { status: "failed", ocr: null } };
  await repository.save(old);
  const views = new MaterialViewService(repository);
  assert.doesNotMatch((await views.get(old.asset.identity.materialId))?.lastError ?? "", /alice/u);
  assert.doesNotMatch((await views.list())[0]?.lastError ?? "", /alice/u);
  const payload = await new MaterialExportService(repository).encode("owner-a");
  assert.equal(payload.toString("utf8").includes("alice"), false);
});
