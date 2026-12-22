import type { MaterialExportPackageV1, MaterialExportRecordV1 } from "../../../material/material-export-restore-validation.js";
import { hashMaterialBytes } from "../../../material/material-identity.js";
import { boundedText, isPlainRecord, plainList, plainRecord, type PlainRecord } from "../../../privacy/restore-data.js";

/**
 * A backup names the workspace it was made in, and every computer has its own. The user picked the
 * file, so its materials move into the workspace that is open.
 */
export function ownedMaterialPackage(payload: Uint8Array, ownerId: string): MaterialExportPackageV1 | Uint8Array {
  let value: unknown;
  try { value = JSON.parse(Buffer.from(payload).toString("utf8")); } catch { return payload; }
  if (!isPlainRecord(value) || !Array.isArray(value.records) || value.ownerId === ownerId) return payload;
  try {
    const records = value.records.map((record) => ownedMaterial(plainRecord(record, "材料"), ownerId));
    return { ...value, ownerId, records } as MaterialExportPackageV1;
  } catch (cause: unknown) { throw new Error("材料备份文件无效", { cause }); }
}

export function ownedMaterial(value: PlainRecord, ownerId: string): MaterialExportRecordV1 {
  const asset = plainRecord(value.asset, "材料");
  const identity = plainRecord(asset.identity, "材料");
  if (hashMaterialBytes(fileBytes(value.bytesBase64)) !== identity.contentHash) throw new Error("材料内容无效");
  return {
    ...value,
    asset: { ...asset, identity: { ...identity, ownerId } },
    ocrBinding: isPlainRecord(value.ocrBinding) ? { ...value.ocrBinding, ownerId } : null,
    relations: plainList(value.relations).map((relation) => ({
      ...plainRecord(relation, "材料关系"),
      citations: plainList(plainRecord(relation, "材料关系").citations)
        .map((citation) => ({ ...plainRecord(citation, "材料引用"), ownerId })),
    })),
  } as unknown as MaterialExportRecordV1;
}

export function fileBytes(value: unknown): Buffer {
  const encoded = boundedText(value, "文件内容", 28 * 1024 * 1024);
  const bytes = Buffer.from(encoded, "base64");
  if (bytes.toString("base64") !== encoded) throw new Error("文件内容无效");
  return bytes;
}
