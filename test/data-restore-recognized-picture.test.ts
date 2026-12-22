import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { deriveMaterialId, hashMaterialBytes, hashMaterialText } from "../src/material/material-identity.js";
import { ocrResultHash } from "../src/material/material-ocr-contract.js";
import { closeWorkspaces, exportWorkspace, openWorkspace, restoreFrom } from "./support/data-restore-workspace.js";

const folder = await mkdtemp(join(tmpdir(), "coolto-restore-picture-"));
test.after(async () => {
  await rm(folder, { recursive: true, force: true, maxRetries: 5 });
  await closeWorkspaces();
});

/** In the order the recognition writes it; an export sorts the names of all fields. */
const RESULT = {
  text: "增长专项二等奖", overallConfidence: 0.96,
  segments: [{
    segmentId: "ocr-1-1", text: "增长专项二等奖", confidence: 0.96, page: 1,
    bbox: { x: 63, y: 218, width: 420, height: 56 },
  }],
  engine: { name: "tesseract-js-wasm", version: "7.0.0" },
};

test("a picture with recognized text comes back from an export", async () => {
  const old = await openWorkspace();
  const bytes = Buffer.from("the bytes of a picture");
  const contentHash = hashMaterialBytes(bytes);
  const materialId = deriveMaterialId(old.ownerId, contentHash);
  await old.materials.save({
    asset: {
      schema: "material.asset", version: 1,
      identity: { materialId, ownerId: old.ownerId, contentHash, contentVersion: 1 },
      metadata: {
        title: "奖状", mediaKind: "png", sourceKind: "user_upload", sourceLabel: null,
        originalFilename: "奖状.png", capturedAt: "2026-12-01T02:00:00.000Z",
      },
      processing: {
        status: "completed",
        ocr: {
          schema: "material.ocr-confidence", version: 1, engine: RESULT.engine, processingStatus: "completed",
          overallConfidence: 0.96, segments: [{ segmentId: "ocr-1-1", confidence: 0.96 }],
          needsUserConfirmation: false, confirmedAt: null, expiresAt: "2027-01-01T02:00:00.000Z",
        },
      },
    },
    lifecycleStatus: "ready", classification: "unclassified", bytes: new Uint8Array(bytes),
    parsedText: null, parsedChunks: [], ocrText: RESULT.text, ocrSegments: RESULT.segments,
    ocrBinding: {
      ownerId: old.ownerId, materialHash: contentHash, materialVersion: 1, jobId: "ocr-job-1",
      resultHash: hashMaterialText(JSON.stringify(RESULT)), confirmedAt: null,
      policy: { minimumOverallConfidence: 0.8, minimumSegmentConfidence: 0.75 },
    },
    relations: [], lastError: null,
  });
  const file = join(folder, "backup.coolto-export.json");
  assert.equal((await exportWorkspace(old, file)).unreadable, 0);

  const fresh = await openWorkspace();
  assert.deepEqual((await restoreFrom(fresh, file)).material, { added: 1, existing: 0, invalid: 0, noRoom: 0 });
  const restored = await fresh.materials.get(materialId);
  assert.equal(restored!.ocrText, RESULT.text);
  assert.deepEqual(restored!.ocrSegments, RESULT.segments);
});

test("the fingerprint of a recognition covers its values, not the order of its fields", () => {
  const { engine: { name, version }, segments: [{ bbox, ...segment }] } = RESULT as { segments: [typeof RESULT.segments[0]] } & typeof RESULT;
  const sorted = {
    engine: { version, name }, overallConfidence: RESULT.overallConfidence, text: RESULT.text,
    segments: [{ bbox: { height: bbox.height, width: bbox.width, x: bbox.x, y: bbox.y }, ...segment }],
  };
  // The fingerprints saved with materials so far were made from this text.
  assert.equal(ocrResultHash(sorted), hashMaterialText(JSON.stringify(RESULT)));
  assert.notEqual(ocrResultHash({ ...sorted, segments: [{ ...segment, bbox: { ...bbox, x: 64 } }] }), ocrResultHash(sorted));
  const withoutPlace = { ...RESULT, segments: [{ ...segment, bbox: null }] };
  assert.equal(ocrResultHash(withoutPlace), hashMaterialText(JSON.stringify(withoutPlace)));
});
