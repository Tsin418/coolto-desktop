import assert from "node:assert/strict";
import test from "node:test";

import { deriveMaterialId, hashMaterialBytes } from "../src/material/material-identity.js";
import { MaterialExportService } from "../src/material/material-export.js";
import { MaterialOcrService, type MaterialOcrRequest, type MaterialOcrResult } from "../src/material/material-ocr-service.js";
import { MemoryMaterialRepository, type MaterialStoredRecord } from "../src/material/material-repository.js";
import { MaterialViewService } from "../src/material/material-view.js";

function queuedPng(ownerId: string): MaterialStoredRecord {
  const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 9, 9, 9]);
  const contentHash = hashMaterialBytes(bytes);
  return {
    asset: {
      schema: "material.asset", version: 1,
      identity: { materialId: deriveMaterialId(ownerId, contentHash), ownerId, contentHash, contentVersion: 1 },
      metadata: { title: "扫描件", mediaKind: "png", sourceKind: "user_upload", sourceLabel: null, originalFilename: "scan.png", capturedAt: "2026-01-02T03:04:05.000Z" },
      processing: { status: "unprocessed", ocr: null },
    },
    lifecycleStatus: "queued", classification: "unclassified", bytes, parsedText: null, parsedChunks: [],
    ocrText: null, ocrSegments: [], relations: [], lastError: null,
  };
}

class ScriptedWorker {
  public fail = false;
  public seen: { ocrText: string | null; segments: number } | undefined;
  public constructor(private readonly repository: MemoryMaterialRepository) {}
  public async process(request: MaterialOcrRequest): Promise<MaterialOcrResult> {
    const current = await this.repository.get(request.materialId);
    this.seen = { ocrText: current?.ocrText ?? null, segments: current?.ocrSegments.length ?? 0 };
    if (this.fail) throw new Error("OCR worker exited (1)");
    return {
      text: "旧 OCR 文本：营收增长 30%", overallConfidence: 0.95,
      segments: [{ segmentId: "ocr-1-1", text: "旧", confidence: 0.95, page: 1, bbox: { x: 1, y: 1, width: 2, height: 2 } }],
      engine: { name: "fake", version: "1" },
    };
  }
  public async cancel(): Promise<void> {}
  public async close(): Promise<void> {}
}

// A rerun dropped the OCR result and binding but kept the old OCR text and segments: the failed
// material still previewed and matched the discarded text, and its export failed to restore.
test("a failed OCR rerun drops the previous OCR text and stays exportable and restorable", async () => {
  const repository = new MemoryMaterialRepository("owner-a");
  const record = queuedPng("owner-a");
  const id = record.asset.identity.materialId;
  await repository.save(record);
  const worker = new ScriptedWorker(repository);
  const ocr = new MaterialOcrService(repository, worker, { expiresInMs: 1 });
  await ocr.process(id);
  await new Promise((resolve) => setTimeout(resolve, 5));

  worker.fail = true;
  await assert.rejects(ocr.process(id), /exited/u);
  assert.deepEqual(worker.seen, { ocrText: null, segments: 0 }, "processing still carried the old OCR text");
  const stored = await repository.get(id);
  assert.equal(stored?.ocrText, null);
  assert.deepEqual(stored?.ocrSegments, []);
  const views = new MaterialViewService(repository);
  assert.equal((await views.get(id))?.status, "failed");
  assert.equal((await views.get(id))?.previewText, null);
  assert.equal((await views.search({ query: "营收增长" })).length, 0);

  const payload = await new MaterialExportService(repository).encode("owner-a");
  assert.equal(await new MaterialExportService(new MemoryMaterialRepository("owner-a")).restore("owner-a", payload), 1);
});

test("an older record that kept unbound OCR text neither previews it nor breaks export/restore", async () => {
  const repository = new MemoryMaterialRepository("owner-a");
  const stale: MaterialStoredRecord = {
    ...queuedPng("owner-a"), lifecycleStatus: "failed", lastError: "OCR worker exited (1)",
    ocrText: "旧 OCR 文本：营收增长 30%",
    ocrSegments: [{ segmentId: "ocr-1-1", text: "旧", confidence: 0.95, page: 1, bbox: null }],
  };
  stale.asset = { ...stale.asset, processing: { status: "failed", ocr: null } };
  await repository.save(stale);
  const views = new MaterialViewService(repository);
  assert.equal((await views.get(stale.asset.identity.materialId))?.previewText, null);
  assert.equal((await views.search({ query: "营收增长" })).length, 0);
  const payload = await new MaterialExportService(repository).encode("owner-a");
  const target = new MemoryMaterialRepository("owner-a");
  assert.equal(await new MaterialExportService(target).restore("owner-a", payload), 1);
  assert.equal((await target.get(stale.asset.identity.materialId))?.ocrText, null);
});
