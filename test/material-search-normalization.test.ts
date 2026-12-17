import assert from "node:assert/strict";
import test from "node:test";

import { extractLayoutText } from "../src/files/pdf-layout.js";
import { deriveMaterialId, hashMaterialBytes } from "../src/material/material-identity.js";
import { MemoryMaterialRepository, type MaterialStoredRecord } from "../src/material/material-repository.js";
import { MaterialViewService } from "../src/material/material-view.js";

function record(ownerId: string, parsedText: string, capturedAt = "2026-01-02T03:04:05.000Z", title = "项目总结"): MaterialStoredRecord {
  const bytes = Buffer.from(parsedText);
  const contentHash = hashMaterialBytes(bytes);
  return {
    asset: {
      schema: "material.asset", version: 1,
      identity: { materialId: deriveMaterialId(ownerId, contentHash), ownerId, contentHash, contentVersion: 1 },
      metadata: { title, mediaKind: "pdf", sourceKind: "user_upload", sourceLabel: null, originalFilename: "summary.pdf", capturedAt },
      processing: { status: "completed", ocr: null },
    },
    lifecycleStatus: "ready", classification: "unclassified", bytes, parsedText, parsedChunks: [],
    ocrText: null, ocrSegments: [], relations: [], lastError: null,
  };
}

async function hits(parsedText: string, query: string): Promise<number> {
  const repository = new MemoryMaterialRepository("owner-a");
  await repository.save(record("owner-a", parsedText));
  return (await new MaterialViewService(repository).search({ query })).length;
}

// Material search lower-cased and substring-matched raw text, so PDF text with Kangxi radicals,
// full-width IME input and phrases split by a layout space were never found.
test("Kangxi-radical text from a PDF is found by the ordinary ideographs", async () => {
  assert.equal(await hits("负责⽤户研究与⽼端客户访谈", "用户研究"), 1);
});

test("full-width input finds half-width text, case-insensitively", async () => {
  assert.equal(await hits("主导 AB 测试，提升 30% 转化", "ＡＢ 测试"), 1);
  assert.equal(await hits("主导 AB 测试", "ab测试"), 1);
});

test("a phrase split across two PDF spans on the same row is still found", async () => {
  const text = extractLayoutText({ items: [
    { str: "转化率提升", transform: [1, 0, 0, 1, 10, 100], width: 50, height: 10 },
    { str: "30%", transform: [1, 0, 0, 1, 61, 100], width: 15, height: 10 },
  ] });
  assert.equal(await hits(text, "提升30%"), 1);
  assert.equal(await hits("转化率提升30%", "提升 30%"), 1);
});

test("unrelated text is still not matched, and results keep newest-first order", async () => {
  assert.equal(await hits("负责用户研究", "用户增长"), 0);
  const repository = new MemoryMaterialRepository("owner-a");
  await repository.saveMany([
    record("owner-a", "用户研究 A", "2026-01-01T00:00:00.000Z", "旧材料"),
    record("owner-a", "⽤户研究 B", "2026-03-01T00:00:00.000Z", "新材料"),
    record("owner-a", "用户 研究 C", "2026-02-01T00:00:00.000Z", "中间材料"),
  ]);
  const titles = (await new MaterialViewService(repository).search({ query: "用户研究" })).map((view) => view.title);
  assert.deepEqual(titles, ["新材料", "中间材料", "旧材料"]);
});
