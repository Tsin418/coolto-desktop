import { materialOcrFailureText } from "./material-error-text.js";
import { hashMaterialText } from "./material-identity.js";
import type { MaterialOcrBinding, MaterialOcrSegmentRecord, MaterialRepository } from "./material-repository.js";
import type { MaterialOcrRequest, MaterialOcrResult } from "./material-ocr-service.js";

export const MAX_OCR_INPUT_BYTES = 20 * 1024 * 1024;
export const MAX_OCR_SEGMENTS = 20_000;
export const OCR_CANCELLED_MESSAGE = "已取消识别";

export type MaterialOcrJobIdentity = Pick<MaterialOcrRequest, "materialId" | "contentHash" | "contentVersion">;

export function assertCurrentOcrJob(
  record: { asset: { identity: { materialId: string; contentHash: string; contentVersion: number } } },
  request: MaterialOcrJobIdentity,
): void {
  if (record.asset.identity.materialId !== request.materialId
    || record.asset.identity.contentHash !== request.contentHash
    || record.asset.identity.contentVersion !== request.contentVersion) {
    throw new Error("OCR 结果已过期，请重新读取当前材料");
  }
}

export function assertOcrBinding(
  ownerId: string,
  materialHash: string,
  materialVersion: number,
  binding: MaterialOcrBinding,
): void {
  if (binding.ownerId !== ownerId || binding.materialHash !== materialHash || binding.materialVersion !== materialVersion) {
    throw new Error("OCR 确认绑定已失效，请重新处理材料");
  }
}

export function validateOcrResult(result: MaterialOcrResult): void {
  if (!result || typeof result.text !== "string" || result.text.length > 180_000
    || !Number.isFinite(result.overallConfidence) || result.overallConfidence < 0
    || result.overallConfidence > 1 || !Array.isArray(result.segments)
    || result.segments.length > MAX_OCR_SEGMENTS || !result.engine?.name || !result.engine.version) {
    throw new Error("OCR worker 返回结果无效");
  }
  const ids = new Set<string>();
  for (const segment of result.segments) {
    if (!validSegment(segment, ids)) throw new Error("OCR 片段结果无效");
  }
}

/**
 * Every field is named, in the order the recognition writes them: an export sorts the fields, and
 * the same result must keep the fingerprint that was saved with it.
 */
export function ocrResultHash(result: MaterialOcrResult): string {
  return hashMaterialText(JSON.stringify({
    text: result.text,
    overallConfidence: result.overallConfidence,
    segments: result.segments.map(({ segmentId, text, confidence, page, bbox }) => ({
      segmentId, text, confidence, page,
      bbox: bbox && { x: bbox.x, y: bbox.y, width: bbox.width, height: bbox.height },
    })),
    engine: { name: result.engine.name, version: result.engine.version },
  }));
}

export function markOcrFailed(
  repository: MaterialRepository,
  materialId: string,
  request: MaterialOcrJobIdentity,
  error: unknown,
): Promise<void> {
  // Raw worker errors can carry absolute paths; the renderer and exports get path-free text.
  return settleWithoutResult(repository, materialId, request, "failed", materialOcrFailureText(error));
}

/** Shutdown is not a failure of the document: it waits for the next start instead. */
export function requeueInterruptedOcr(
  repository: MaterialRepository,
  materialId: string,
  request: MaterialOcrJobIdentity,
): Promise<void> {
  return settleWithoutResult(repository, materialId, request, "queued", null);
}

/** A record that waits for text although no job works on it must not wait forever. */
export async function markOcrAbandoned(repository: MaterialRepository, materialId: string): Promise<void> {
  const current = await repository.get(materialId);
  if (current?.lifecycleStatus !== "queued" && current?.lifecycleStatus !== "processing") return;
  await markOcrFailed(repository, materialId, current.asset.identity, new Error(OCR_CANCELLED_MESSAGE));
}

/** A status that cannot be written leaves the material "processing", with no way to start it again. */
const SETTLE_ATTEMPTS = 3;

async function settleWithoutResult(
  repository: MaterialRepository,
  materialId: string,
  request: MaterialOcrJobIdentity,
  lifecycleStatus: "failed" | "queued",
  lastError: string | null,
): Promise<void> {
  for (let attempt = 1; attempt <= SETTLE_ATTEMPTS; attempt += 1) {
    try {
      const current = await repository.get(materialId);
      if (!current) return;
      assertCurrentOcrJob(current, request);
      await repository.update(materialId, (record) => {
        assertCurrentOcrJob(record, request);
        return {
          ...record,
          lifecycleStatus,
          asset: { ...record.asset, processing: { status: lifecycleStatus === "failed" ? "failed" : "unprocessed", ocr: null } },
          // A run without a result keeps no OCR text, so the previous run's text must not stay searchable.
          ocrText: null,
          ocrSegments: [],
          ocrBinding: undefined,
          lastError,
        };
      });
      return;
    } catch {
      // Best-effort: a newer generation owns the record, or the repository is busy for a moment.
      if (attempt < SETTLE_ATTEMPTS) await new Promise((resolve) => setTimeout(resolve, 200 * attempt));
    }
  }
}

function validSegment(segment: MaterialOcrSegmentRecord, ids: Set<string>): boolean {
  if (!segment.segmentId || ids.has(segment.segmentId) || typeof segment.text !== "string"
    || !Number.isFinite(segment.confidence) || segment.confidence < 0 || segment.confidence > 1) return false;
  ids.add(segment.segmentId);
  if (segment.page !== null && (!Number.isSafeInteger(segment.page) || segment.page < 1)) return false;
  return !segment.bbox || Object.values(segment.bbox).every((value) => Number.isFinite(value) && value >= 0);
}
