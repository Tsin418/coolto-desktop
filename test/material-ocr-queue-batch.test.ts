import assert from "node:assert/strict";
import test from "node:test";

import { deriveMaterialId, hashMaterialBytes } from "../src/material/material-identity.js";
import { MaterialOcrService, type MaterialOcrRequest, type MaterialOcrResult } from "../src/material/material-ocr-service.js";
import { MemoryMaterialRepository, type MaterialStoredRecord } from "../src/material/material-repository.js";
import { MaterialViewService } from "../src/material/material-view.js";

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

// Import fires OCR for each scan and swallows the rejection. The service accepted one active and
// one queued job and rejected the rest ("OCR 队列已满"), so the third scan stayed 等待 OCR forever.
test("every scan imported in one batch is OCR'd one at a time", async () => {
  const repository = new MemoryMaterialRepository("owner-a");
  const records = [1, 2, 3, 4, 5].map((seed) => queuedPng("owner-a", seed));
  await repository.saveMany(records);
  let running = 0;
  let peak = 0;
  const requests: MaterialOcrRequest[] = [];
  const worker = {
    async process(request: MaterialOcrRequest): Promise<MaterialOcrResult> {
      requests.push(request);
      running += 1;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, 10));
      running -= 1;
      return { text: `text ${request.materialId}`, overallConfidence: 0.95,
        segments: [{ segmentId: "s1", text: "t", confidence: 0.95, page: 1, bbox: null }],
        engine: { name: "fake", version: "1" } };
    },
    async cancel() {}, async close() {},
  };
  const ocr = new MaterialOcrService(repository, worker);
  const started = Date.now();
  const results = await Promise.allSettled(records.map((record) => ocr.process(record.asset.identity.materialId)));
  assert.deepEqual(results.map((result) => result.status), records.map(() => "fulfilled"));
  assert.equal(peak, 1);
  const views = await new MaterialViewService(repository).list();
  assert.deepEqual(views.map((view) => view.status).sort(), records.map(() => "unclassified"));
  // Each job's bytes match its own material, and its deadline starts when it actually runs.
  for (const request of requests) {
    const record = records.find((item) => item.asset.identity.materialId === request.materialId)!;
    assert.deepEqual(Buffer.from(request.bytes), Buffer.from(record.bytes));
    assert.ok(Date.parse(request.deadlineAt) >= started + 600_000);
  }
});

test("a waiting job can still be cancelled and the others continue", async () => {
  const repository = new MemoryMaterialRepository("owner-a");
  const records = [11, 12, 13].map((seed) => queuedPng("owner-a", seed));
  await repository.saveMany(records);
  const worker = {
    async process(request: MaterialOcrRequest): Promise<MaterialOcrResult> {
      await new Promise((resolve) => setTimeout(resolve, 10));
      return { text: `text ${request.materialId}`, overallConfidence: 0.95,
        segments: [{ segmentId: "s1", text: "t", confidence: 0.95, page: 1, bbox: null }],
        engine: { name: "fake", version: "1" } };
    },
    async cancel() {}, async close() {},
  };
  const ocr = new MaterialOcrService(repository, worker);
  const runs = records.map((record) => ocr.process(record.asset.identity.materialId));
  await new Promise<void>((resolve) => setImmediate(resolve));
  await ocr.cancel(records[1]!.asset.identity.materialId);
  const results = await Promise.allSettled(runs);
  assert.deepEqual(results.map((result) => result.status), ["fulfilled", "rejected", "fulfilled"]);
});
