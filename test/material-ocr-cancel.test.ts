import assert from "node:assert/strict";
import test from "node:test";

import { hashMaterialBytes } from "../src/material/material-identity.js";
import { MaterialOcrService, type MaterialOcrWorkerPort } from "../src/material/material-ocr-service.js";
import { MemoryMaterialRepository, type MaterialStoredRecord } from "../src/material/material-repository.js";

function record(id: string, status: MaterialStoredRecord["lifecycleStatus"] = "queued"): MaterialStoredRecord {
  const bytes = Buffer.from(id);
  return {
    asset: {
      schema: "material.asset", version: 1,
      identity: { materialId: id, ownerId: "owner-a", contentHash: hashMaterialBytes(bytes), contentVersion: 1 },
      metadata: { title: "扫描件", mediaKind: "png", sourceKind: "user_upload", sourceLabel: null, originalFilename: "scan.png", capturedAt: "2026-01-02T03:04:05.000Z" },
      processing: { status: status === "processing" ? "processing" : "unprocessed", ocr: null },
    },
    lifecycleStatus: status, bytes, parsedText: null, parsedChunks: [], ocrText: null, ocrSegments: [], relations: [], lastError: null,
  };
}

const RESULT = { text: "文字", overallConfidence: 0.96, segments: [], engine: { name: "fake", version: "1" } };

/** Answers only when the test says so; cancelling does not stop it, as a result already on its way. */
function heldWorker() {
  const jobs: string[] = [];
  const cancelled: string[] = [];
  let answer = (): void => undefined;
  const port: MaterialOcrWorkerPort = {
    process: (request) => new Promise((resolve) => { jobs.push(request.materialId); answer = () => resolve(RESULT); }),
    cancel: async (jobId) => { cancelled.push(jobId); },
    close: async () => undefined,
  };
  return { port, jobs, cancelled, answer: () => answer() };
}

const until = async (ready: () => boolean): Promise<void> => {
  while (!ready()) await new Promise((resolve) => setImmediate(resolve));
};

test("cancelling a running recognition keeps no result and leaves the material ready to try again", async () => {
  const repository = new MemoryMaterialRepository("owner-a");
  await repository.save(record("mat_one"));
  const worker = heldWorker();
  const service = new MaterialOcrService(repository, worker.port);
  const run = assert.rejects(service.process("mat_one"), /已取消识别/u);
  await until(() => worker.jobs.length === 1);
  await service.cancel("mat_one");
  worker.answer();
  await run;
  assert.equal(worker.cancelled.length, 1);
  const current = await repository.get("mat_one");
  assert.deepEqual([current?.lifecycleStatus, current?.lastError, current?.ocrText], ["failed", "已取消识别", null]);

  const again = service.process("mat_one");
  await until(() => worker.jobs.length === 2);
  worker.answer();
  await again;
  assert.equal((await repository.get("mat_one"))?.lifecycleStatus, "ready");
});

test("a waiting material that is cancelled is not recognized, and the others still are", async () => {
  const repository = new MemoryMaterialRepository("owner-a");
  await repository.save(record("mat_one"));
  await repository.save(record("mat_two"));
  const worker = heldWorker();
  const service = new MaterialOcrService(repository, worker.port);
  const one = service.process("mat_one");
  const two = assert.rejects(service.process("mat_two"), /已取消识别/u);
  await until(() => worker.jobs.length === 1);
  await service.cancel("mat_two");
  await two;
  worker.answer();
  await one;
  assert.deepEqual(worker.jobs, ["mat_one"]);
  assert.equal((await repository.get("mat_two"))?.lifecycleStatus, "failed");
});

test("a material left in processing with no job working on it can be given up", async () => {
  const repository = new MemoryMaterialRepository("owner-a");
  await repository.save(record("mat_left", "processing"));
  await repository.save(record("mat_done", "ready"));
  const service = new MaterialOcrService(repository, heldWorker().port);
  await service.cancel("mat_left");
  await service.cancel("mat_done");
  assert.equal((await repository.get("mat_left"))?.lifecycleStatus, "failed");
  assert.equal((await repository.get("mat_done"))?.lifecycleStatus, "ready");
});

test("the failure is written although the repository is busy for a moment", async () => {
  let refusals = 2;
  const repository = new (class extends MemoryMaterialRepository {
    public override async update(id: string, change: (current: MaterialStoredRecord) => MaterialStoredRecord): Promise<MaterialStoredRecord> {
      const next = await super.get(id);
      // The first write marks the job as running; the ones after it report its failure.
      if (next?.lifecycleStatus === "processing" && refusals > 0) { refusals -= 1; throw new Error("材料本地锁繁忙"); }
      return super.update(id, change);
    }
  })("owner-a");
  await repository.save(record("mat_busy"));
  const service = new MaterialOcrService(repository, {
    process: async () => { throw new Error("识别没有完成，请重试"); },
    cancel: async () => undefined,
    close: async () => undefined,
  });
  await assert.rejects(service.process("mat_busy"), /请重试/u);
  assert.equal((await repository.get("mat_busy"))?.lifecycleStatus, "failed");
});

test("a cancel that arrives while the material is still being read is not lost", { timeout: 10_000 }, async () => {
  const repository = new MemoryMaterialRepository("owner-a");
  // A retry: the record says "failed", so nothing in it tells a cancel that a job is about to start.
  await repository.save(record("mat_one", "failed"));
  const worker = heldWorker();
  const service = new MaterialOcrService(repository, worker.port);
  const run = assert.rejects(service.process("mat_one"), /已取消识别/u);
  await service.cancel("mat_one");
  await run;
  assert.deepEqual(worker.jobs, []);

  const again = service.process("mat_one");
  await until(() => worker.jobs.length === 1);
  worker.answer();
  await again;
  assert.equal((await repository.get("mat_one"))?.lifecycleStatus, "ready");
});
