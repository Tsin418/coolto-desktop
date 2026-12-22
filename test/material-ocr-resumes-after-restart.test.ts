import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { hashMaterialBytes } from "../src/material/material-identity.js";
import { MaterialOcrService, type MaterialOcrWorkerPort } from "../src/material/material-ocr-service.js";
import {
  EncryptedMaterialRepository,
  type MaterialLifecycleStatus,
  type MaterialStoredRecord,
} from "../src/material/material-repository.js";

const KEY = Buffer.alloc(32, 7);

function record(index: number, lifecycleStatus: MaterialLifecycleStatus): MaterialStoredRecord {
  const bytes = Buffer.from([index]);
  return {
    asset: {
      schema: "material.asset", version: 1,
      identity: { materialId: `mat_${index}`, ownerId: "owner-a", contentHash: hashMaterialBytes(bytes), contentVersion: 1 },
      metadata: { title: `扫描件 ${index}`, mediaKind: "png", sourceKind: "user_upload", sourceLabel: null,
        originalFilename: `scan-${index}.png`, capturedAt: "2026-01-02T03:04:05.000Z" },
      processing: { status: lifecycleStatus === "processing" ? "processing" : lifecycleStatus === "failed" ? "failed" : "unprocessed", ocr: null },
    },
    lifecycleStatus, bytes, parsedText: null, parsedChunks: [],
    ocrText: null, ocrSegments: [], relations: [], lastError: null,
  };
}

function worker(seen: string[]): MaterialOcrWorkerPort {
  return {
    process: async (request) => {
      seen.push(request.materialId);
      return { text: "识别文本", overallConfidence: 0.95, engine: { name: "test", version: "1" },
        segments: [{ segmentId: "s1", text: "识别文本", confidence: 0.95, page: 1, bbox: null }] };
    },
    cancel: async () => undefined, close: async () => undefined,
  };
}

async function withRoot(run: (root: string) => Promise<void>): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), "coolto-ocr-resume-"));
  try { await run(root); } finally { await rm(root, { recursive: true, force: true, maxRetries: 5 }); }
}

test("OCR left waiting or running when the app closed is picked up at the next start", () => withRoot(async (root) => {
  const before = new EncryptedMaterialRepository(root, "owner-a", KEY);
  await before.saveMany([record(1, "queued"), record(2, "processing"), record(3, "failed")]);

  const after = new EncryptedMaterialRepository(root, "owner-a", KEY);
  const seen: string[] = [];
  const service = new MaterialOcrService(after, worker(seen));
  await service.resumePending();

  assert.deepEqual(seen.sort(), ["mat_1", "mat_2"]);
  assert.equal((await after.get("mat_1"))?.lifecycleStatus, "ready");
  assert.equal((await after.get("mat_2"))?.lifecycleStatus, "ready");
  // A run that failed on its own stays failed: the user decides whether to retry it.
  assert.equal((await after.get("mat_3"))?.lifecycleStatus, "failed");
}));

test("closing the app during a run leaves the material waiting, not failed", () => withRoot(async (root) => {
  const repository = new EncryptedMaterialRepository(root, "owner-a", KEY);
  await repository.saveMany([record(1, "queued"), record(2, "queued")]);
  let abort: ((error: Error) => void) | undefined;
  let started: (() => void) | undefined;
  const running = new Promise<void>((resolve) => { started = resolve; });
  const service = new MaterialOcrService(repository, {
    process: () => new Promise((_resolve, reject) => { abort = reject; started?.(); }),
    cancel: async () => undefined,
    close: async () => { abort?.(new Error("OCR worker 已关闭")); },
  });
  const resumed = service.resumePending();
  await running;
  await service.close();
  await resumed;
  for (const id of ["mat_1", "mat_2"]) {
    const current = await repository.get(id);
    assert.equal(current?.lifecycleStatus, "queued", id);
    assert.equal(current?.asset.processing.status, "unprocessed", id);
    assert.equal(current?.lastError, null, id);
  }
}));

test("one material that cannot be read does not stop the others", () => withRoot(async (root) => {
  const repository = new EncryptedMaterialRepository(root, "owner-a", KEY);
  await repository.saveMany([record(1, "queued"), record(2, "queued")]);
  const seen: string[] = [];
  const base = worker(seen);
  const service = new MaterialOcrService(repository, { ...base, process: async (request) => {
    if (request.materialId === "mat_1") throw new Error("OCR worker exited (1)");
    return base.process(request);
  } });
  await service.resumePending();
  assert.equal((await repository.get("mat_1"))?.lifecycleStatus, "failed");
  assert.equal((await repository.get("mat_2"))?.lifecycleStatus, "ready");
}));
