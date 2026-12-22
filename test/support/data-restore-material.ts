import { deriveMaterialId, hashMaterialBytes } from "../../src/material/material-identity.js";
import type { MaterialRepository } from "../../src/material/material-repository.js";

export const MATERIAL_BYTES = Buffer.from("增长复盘：三个月内转化率提升 18%。", "utf8");

/** A classified text material that cites itself for one experience, as the library stores it. */
export async function materialIdForTest(
  repository: MaterialRepository, ownerId: string, experienceId: string,
): Promise<string> {
  const contentHash = hashMaterialBytes(MATERIAL_BYTES);
  const materialId = deriveMaterialId(ownerId, contentHash);
  const text = MATERIAL_BYTES.toString("utf8");
  await repository.save({
    asset: {
      schema: "material.asset", version: 1,
      identity: { materialId, ownerId, contentHash, contentVersion: 1 },
      metadata: {
        title: "增长复盘", mediaKind: "text", sourceKind: "user_upload", sourceLabel: null,
        originalFilename: "增长复盘.txt", capturedAt: "2026-12-01T02:00:00.000Z",
      },
      processing: { status: "completed", ocr: null },
    },
    lifecycleStatus: "ready", classification: "classified", bytes: new Uint8Array(MATERIAL_BYTES),
    parsedText: text, parsedChunks: [{ id: "chunk-1", index: 0, label: "全文", text }],
    ocrText: null, ocrSegments: [], lastError: null,
    relations: [{
      relationId: "relation-1", experienceId, createdAt: "2026-12-01T02:00:00.000Z",
      citations: [{
        schema: "material.citation", version: 1, ownerId, materialId, materialHash: contentHash, materialVersion: 1,
        location: { kind: "paragraph", paragraph: 1, sectionLabel: null },
      }],
    }],
  });
  return materialId;
}
