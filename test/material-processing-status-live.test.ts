import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { deriveMaterialId, hashMaterialBytes } from "../src/material/material-identity.js";
import { EncryptedMaterialRepository, type MaterialStoredRecord } from "../src/material/material-repository.js";
import { MaterialViewService } from "../src/material/material-view.js";

function queued(ownerId: string, seed: number): MaterialStoredRecord {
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

function markProcessing(current: MaterialStoredRecord): MaterialStoredRecord {
  return { ...current, lifecycleStatus: "processing", asset: { ...current.asset, processing: { status: "processing", ocr: null } } };
}

// Crash recovery (processing -> queued "OCR interrupted") ran on every read, so a live OCR job
// never read back as processing, and any other save in the meantime wrote "queued" to disk.
test("a record this process marked processing reads back as processing and survives other saves", async () => {
  const root = await mkdtemp(join(tmpdir(), "coolto-material-processing-"));
  try {
    const key = randomBytes(32);
    const repository = new EncryptedMaterialRepository(root, "owner-a", key);
    const live = queued("owner-a", 1);
    const id = live.asset.identity.materialId;
    await repository.save(live);
    await repository.update(id, markProcessing);
    const views = new MaterialViewService(repository);
    assert.equal((await views.get(id))?.status, "processing");
    assert.equal((await views.get(id))?.lastError, null);
    assert.equal((await views.list())[0]?.status, "processing");

    await repository.save(queued("owner-a", 2));
    assert.equal((await repository.get(id))?.lifecycleStatus, "processing");
    const reopened = new EncryptedMaterialRepository(root, "owner-a", key);
    // A fresh process finds the record still processing on disk: that is a crash leftover.
    assert.equal((await reopened.get(id))?.lifecycleStatus, "queued");
  } finally {
    await rm(root, { recursive: true, force: true, maxRetries: 5 });
  }
});

test("a crash leftover stays recovered across reads and saves, and a new OCR run shows processing", async () => {
  const root = await mkdtemp(join(tmpdir(), "coolto-material-processing-"));
  try {
    const key = randomBytes(32);
    const first = new EncryptedMaterialRepository(root, "owner-a", key);
    const leftover = markProcessing(queued("owner-a", 3));
    const id = leftover.asset.identity.materialId;
    await first.save(leftover);

    const reopened = new EncryptedMaterialRepository(root, "owner-a", key);
    assert.equal((await reopened.get(id))?.lifecycleStatus, "queued");
    assert.equal((await reopened.list())[0]?.lastError, "OCR interrupted; queued for retry");
    // Waiting for its next turn is a status, not an error to show.
    const views = new MaterialViewService(reopened);
    const [listed] = await views.list();
    assert.deepEqual([listed?.status, listed?.lastError], ["queued", null]);
    assert.equal((await views.get(listed!.materialId))?.lastError, null);
    await reopened.save(queued("owner-a", 4));
    assert.equal((await reopened.get(id))?.lifecycleStatus, "queued");

    await reopened.update(id, markProcessing);
    assert.equal((await reopened.get(id))?.lifecycleStatus, "processing");
  } finally {
    await rm(root, { recursive: true, force: true, maxRetries: 5 });
  }
});
