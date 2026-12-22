import { win32 } from "node:path";
import { createHash } from "node:crypto";

import { answerSlotKey } from "../../../../agent-task/answer-vault-key.js";
import { isAnswerVaultCategory, type AnswerVaultWriteInputV1 } from "../../../../agent-task/answer-vault-types.js";
import { validateDeliveryResumeContent } from "../../../../delivery-resume-files/file-validation.js";
import { DELIVERY_RESUME_SLOTS } from "../../../../delivery-resume-files/manifest.js";
import { hashMaterialBytes } from "../../../../material/material-identity.js";
import {
  parseMaterialExportPackage, type MaterialExportPackageV1, type MaterialExportRecordV1,
} from "../../../../material/material-export-restore-validation.js";
import {
  boundedText, isPlainRecord, plainList, plainRecord, recordId, timestampText, type PlainRecord,
} from "../../../../privacy/restore-data.js";
import { RestoreSelection, type RestorePart } from "./restore-plan.js";

/** Original resumes. They get new ids here, so applications are pointed at those. */
export const planDeliveryFileRestore: RestorePart = async (input) => {
  const { deliveryFiles } = input.targets;
  const stored = await deliveryFiles.list();
  const byHash = new Map(stored.map((file) => [file.sha256, file.id]));
  const selection = new RestoreSelection<{
    id: string; filename: string; title: string; preferred: boolean; content: Buffer;
  }>("delivery_file", DELIVERY_RESUME_SLOTS.length - stored.length);
  for (const value of input.content.deliveryFiles) {
    selection.add(() => {
      const file = plainRecord(value, "原始简历");
      const content = fileBytes(file.contentBase64);
      // The export may come from the other system: win32 knows both separators and drive letters.
      const filename = win32.basename(boundedText(file.originalFilename, "文件名", 255));
      validateDeliveryResumeContent(filename, content);
      return {
        id: recordId(file.id), filename, content, preferred: file.preferred === true,
        title: boundedText(file.title, "文件名称", 240),
      };
    }, (file) => {
      const known = byHash.get(createHash("sha256").update(file.content).digest("hex"));
      if (known) input.deliveryFileIds.set(file.id, known);
      return known !== undefined;
    });
  }
  return {
    counts: [selection.count()],
    write: async () => {
      for (const file of selection.added) {
        const saved = await deliveryFiles.importContent(file.filename, file.content);
        input.deliveryFileIds.set(file.id, saved.id);
        if (saved.title !== file.title) await deliveryFiles.rename(saved.id, file.title);
        if (file.preferred && stored.length === 0) await deliveryFiles.setPreferred(saved.id);
      }
    },
  };
};

/** Uploaded materials, each checked by the rules of the material library itself. */
export const planMaterialRestore: RestorePart = async (input) => {
  const { material, ownerId } = input.targets;
  const asPackage = (records: MaterialExportRecordV1[]): MaterialExportPackageV1 => ({
    schema: "material.export", version: 1, ownerId, exportedAt: input.exportedAt, records,
  });
  const taken = new Set((await material.list())
    .flatMap(({ asset }) => [asset.identity.materialId, asset.identity.contentHash]));
  const selection = new RestoreSelection<{ id: string; hash: string; record: MaterialExportRecordV1 }>("material");
  for (const value of input.content.materials) {
    selection.add(() => {
      const record = ownedMaterial(plainRecord(value, "材料"), ownerId);
      parseMaterialExportPackage(asPackage([record]), ownerId);
      return { id: record.asset.identity.materialId, hash: record.asset.identity.contentHash, record };
    }, ({ id, hash }) => taken.has(id) || taken.has(hash));
  }
  return {
    counts: [selection.count()],
    write: async () => {
      // One by one: a full disk keeps what fits, and the next restore goes on from there.
      for (const { record } of selection.added) await material.restorePackage(asPackage([record]));
    },
  };
};

function ownedMaterial(value: PlainRecord, ownerId: string): MaterialExportRecordV1 {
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

/** Answers the user confirmed for application forms; an expired one is not brought back. */
export const planAnswerRestore: RestorePart = async (input) => {
  const { answers } = input.targets;
  const taken = new Set(input.content.answers.length > 0 ? (await answers.all()).map(answerSlotKey) : []);
  const now = Date.now();
  const selection = new RestoreSelection<{ id: string; answer: AnswerVaultWriteInputV1 & { confirmedAt: string } }>("answer");
  for (const value of input.content.answers) {
    selection.add(() => {
      const entry = plainRecord(value, "投递答案");
      if (!isAnswerVaultCategory(entry.category)) throw new Error("投递答案无效");
      const expiresAt = entry.expiresAt == null ? null : timestampText(entry.expiresAt);
      if (expiresAt && Date.parse(expiresAt) <= now) return undefined;
      const answer = {
        category: entry.category, questionKey: boundedText(entry.questionKey, "投递答案", 500),
        value: boundedText(entry.value, "投递答案", 2_000), confirmedAt: timestampText(entry.confirmedAt), expiresAt,
        scopeDomains: plainList(entry.scopeDomains).map((domain) => boundedText(domain, "投递答案", 253)),
      };
      return { id: answerSlotKey(answer), answer };
    }, ({ id }) => taken.has(id));
  }
  for (const item of [...selection.added]) await answers.validate(item.answer).catch(() => selection.reject(item));
  return {
    counts: [selection.count()],
    write: async () => { for (const { answer } of selection.added) await answers.upsert(answer); },
  };
};

function fileBytes(value: unknown): Buffer {
  const encoded = boundedText(value, "文件内容", 28 * 1024 * 1024);
  const bytes = Buffer.from(encoded, "base64");
  if (bytes.toString("base64") !== encoded) throw new Error("文件内容无效");
  return bytes;
}
