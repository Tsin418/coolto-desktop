import assert from "node:assert/strict";
import test from "node:test";

import { deriveMaterialId, hashMaterialBytes } from "../src/material/material-identity.js";
import { MaterialExportService } from "../src/material/material-export.js";
import { MAX_MATERIAL_EXPORT_RECORDS } from "../src/material/material-export-restore-validation.js";
import { MemoryMaterialRepository, type MaterialRepository, type MaterialStoredRecord } from "../src/material/material-repository.js";

function textRecord(ownerId: string, index: number): MaterialStoredRecord {
  const bytes = Buffer.from(`material number ${index}`);
  const contentHash = hashMaterialBytes(bytes);
  return {
    asset: {
      schema: "material.asset", version: 1,
      identity: { materialId: deriveMaterialId(ownerId, contentHash), ownerId, contentHash, contentVersion: 1 },
      metadata: { title: `材料 ${index}`, mediaKind: "text", sourceKind: "user_upload", sourceLabel: null, originalFilename: `m${index}.txt`, capturedAt: "2026-01-02T03:04:05.000Z" },
      processing: { status: "completed", ocr: null },
    },
    lifecycleStatus: "ready", classification: "unclassified", bytes, parsedText: `text ${index}`, parsedChunks: [],
    ocrText: null, ocrSegments: [], relations: [], lastError: null,
  };
}

// Restore capped the record list with the per-material relation limit (200), so a library of
// 201+ materials exported fine and could never be restored.
test("an export of more than 200 materials restores into an empty library", async () => {
  const source = new MemoryMaterialRepository("owner-a");
  await source.saveMany(Array.from({ length: 201 }, (_value, index) => textRecord("owner-a", index)));
  const payload = await new MaterialExportService(source).encode("owner-a");
  const target = new MemoryMaterialRepository("owner-a");
  assert.equal(await new MaterialExportService(target).restore("owner-a", payload), 201);
  assert.equal((await target.list()).length, 201);
});

test("export refuses a library larger than restore accepts instead of writing an unrestorable file", async () => {
  const one = textRecord("owner-a", 1);
  const repository = { exportAll: async () => Array.from({ length: MAX_MATERIAL_EXPORT_RECORDS + 1 }, () => one) };
  await assert.rejects(
    new MaterialExportService(repository as unknown as MaterialRepository).export("owner-a"),
    new RegExp(`${MAX_MATERIAL_EXPORT_RECORDS}`, "u"),
  );
});

test("restore still rejects a record list beyond the shared limit", async () => {
  const target = new MemoryMaterialRepository("owner-a");
  const records = Array.from({ length: MAX_MATERIAL_EXPORT_RECORDS + 1 }, () => ({}));
  await assert.rejects(
    new MaterialExportService(target).restore("owner-a", {
      schema: "material.export", version: 1, ownerId: "owner-a", exportedAt: "2026-01-02T03:04:05.000Z", records,
    } as never),
    /记录列表无效/u,
  );
});
