import type { MaterialExportRecordV1 } from "../../../material/material-export-restore-validation.js";
import { hashMaterialBytes } from "../../../material/material-identity.js";
import { boundedText, isPlainRecord, plainList, plainRecord, type PlainRecord } from "../../../privacy/restore-data.js";

/** An export was made in another workspace: its materials move into the one that is open. */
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
