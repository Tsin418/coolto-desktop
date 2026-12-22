import assert from "node:assert/strict";
import test from "node:test";

import { hashMaterialBytes } from "../src/material/material-identity.js";
import { MaterialOcrService, type MaterialOcrWorkerPort } from "../src/material/material-ocr-service.js";
import { MemoryMaterialRepository, type MaterialStoredRecord } from "../src/material/material-repository.js";
import { MaterialViewService } from "../src/material/material-view.js";

const LONG = `第一行。${"很长的识别结果。".repeat(400)}最后一行。`;

function scan(): MaterialStoredRecord {
  const bytes = Buffer.from([1, 2, 3]);
  return {
    asset: {
      schema: "material.asset", version: 1,
      identity: { materialId: "mat_scan", ownerId: "owner-a", contentHash: hashMaterialBytes(bytes), contentVersion: 1 },
      metadata: { title: "扫描件", mediaKind: "png", sourceKind: "user_upload", sourceLabel: null, originalFilename: "scan.png", capturedAt: "2026-01-02T03:04:05.000Z" },
      processing: { status: "unprocessed", ocr: null },
    },
    lifecycleStatus: "queued", bytes, parsedText: null, parsedChunks: [],
    ocrText: null, ocrSegments: [], relations: [], lastError: null,
  };
}

const worker: MaterialOcrWorkerPort = {
  process: async () => ({
    text: LONG, overallConfidence: 0.4, engine: { name: "test-local", version: "1" },
    segments: [{ segmentId: "ocr-1", text: LONG.slice(0, 20), confidence: 0.4, page: 1, bbox: { x: 1, y: 2, width: 3, height: 4 } }],
  }),
  cancel: async () => undefined,
  close: async () => undefined,
};

// The page showed 1,200 characters and an empty box "to correct the text".
test("the whole recognized text can be checked while it waits for the user", async () => {
  const repository = new MemoryMaterialRepository("owner-a");
  await repository.save(scan());
  const views = new MaterialViewService(repository);
  const ocr = new MaterialOcrService(repository, worker);
  assert.equal((await views.get("mat_scan"))?.text, "");
  await ocr.process("mat_scan");
  assert.equal((await views.get("mat_scan"))?.text, LONG);
  assert.equal((await views.list())[0]?.text, undefined, "the list stays small");
  await ocr.confirm("mat_scan", "改正后的文字");
  assert.equal((await views.get("mat_scan"))?.text, "改正后的文字");
  assert.equal((await views.get("mat_scan"))?.previewText, "改正后的文字");
});

// Recognized text expires after 30 days; doing it again would throw the user's corrections away.
test("text the user has confirmed does not expire", async () => {
  const repository = new MemoryMaterialRepository("owner-a");
  await repository.save(scan());
  const ocr = new MaterialOcrService(repository, worker, { expiresInMs: 40 });
  await ocr.process("mat_scan");
  await ocr.confirm("mat_scan", "改正后的文字");
  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.equal((await new MaterialViewService(repository).get("mat_scan"))?.status, "unclassified");
});

// Searching listed the newest first, the plain list the oldest, so a new import was out of sight.
test("the list starts with the newest material, like a search", async () => {
  const repository = new MemoryMaterialRepository("owner-a");
  for (const [id, capturedAt] of [["mat_old", "2026-01-01T00:00:00.000Z"], ["mat_new", "2026-03-01T00:00:00.000Z"]] as const) {
    const record = scan();
    const bytes = Buffer.from(id);
    await repository.save({
      ...record, bytes, lifecycleStatus: "ready",
      asset: {
        ...record.asset, metadata: { ...record.asset.metadata, capturedAt },
        identity: { ...record.asset.identity, materialId: id, contentHash: hashMaterialBytes(bytes) },
      },
    });
  }
  const views = new MaterialViewService(repository);
  assert.deepEqual((await views.list()).map((item) => item.materialId), ["mat_new", "mat_old"]);
  assert.deepEqual((await views.list({ query: "扫描" })).map((item) => item.materialId), ["mat_new", "mat_old"]);
});
