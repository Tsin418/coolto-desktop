import type { OCRConfidenceV1, OCRTrustPolicyV1 } from "./material-ocr-confidence.js";
import { MAX_OCR_SEGMENTS, ocrResultHash } from "./material-ocr-contract.js";
import type { MaterialOcrResult } from "./material-ocr-service.js";
import type { MaterialOcrBinding, MaterialStoredRecord } from "./material-repository.js";

/** The record with the recognized text, and whether the user still has to check it. */
export function completedOcrRecord(
  record: MaterialStoredRecord,
  result: MaterialOcrResult,
  job: { jobId: string; policy: OCRTrustPolicyV1; expiresAt: string },
): MaterialStoredRecord {
  const { minimumOverallConfidence, minimumSegmentConfidence } = job.policy;
  const segments = result.segments.slice(0, MAX_OCR_SEGMENTS);
  const needsConfirmation = result.overallConfidence < minimumOverallConfidence
    || segments.some((segment) => segment.confidence < minimumSegmentConfidence);
  const ocr: OCRConfidenceV1 = {
    schema: "material.ocr-confidence", version: 1, engine: result.engine,
    processingStatus: "completed", overallConfidence: result.overallConfidence,
    segments: segments.map((segment) => ({ segmentId: segment.segmentId, confidence: segment.confidence })),
    needsUserConfirmation: needsConfirmation, confirmedAt: null, expiresAt: job.expiresAt,
  };
  const binding: MaterialOcrBinding = {
    ownerId: record.asset.identity.ownerId,
    materialHash: record.asset.identity.contentHash,
    materialVersion: record.asset.identity.contentVersion,
    jobId: job.jobId,
    resultHash: ocrResultHash(result),
    policy: { minimumOverallConfidence, minimumSegmentConfidence },
    confirmedAt: null,
  };
  return {
    ...record,
    lifecycleStatus: needsConfirmation ? "needs_confirmation" : "ready",
    asset: { ...record.asset, processing: { status: "completed", ocr } },
    ocrText: result.text,
    ocrSegments: segments,
    ocrBinding: binding,
    lastError: null,
  };
}
