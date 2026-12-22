import type { RevisionDeliveryManifest } from "../export/types.js";
import { parseShortfallCodes, sameShortfalls } from "./below-standard-delivery.js";

const DELIVERY_MANIFEST_KEYS: Record<string, true> = { consumer: true, candidateId: true, revision: true, observedRevision: true, sourceFingerprint: true, structureHash: true, compileHash: true, shortfalls: true };

export function parseRevisionDeliveryManifest(
  value: unknown,
): RevisionDeliveryManifest | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("简历交付版本参数无效");
  }
  const record = value as Record<string, unknown>;
  if (
    Object.keys(record).some((key) => !DELIVERY_MANIFEST_KEYS[key]) ||
    !isConsumer(record.consumer) ||
    !isNonEmptyString(record.candidateId) ||
    !isRevision(record.revision) ||
    !isRevision(record.observedRevision) ||
    !isNonEmptyString(record.sourceFingerprint) ||
    !isSha256(record.structureHash) ||
    !isSha256(record.compileHash)
  ) {
    throw new Error("简历交付版本参数无效");
  }
  const shortfalls = parseShortfallCodes(record.shortfalls);
  return {
    consumer: record.consumer,
    candidateId: record.candidateId,
    revision: record.revision,
    observedRevision: record.observedRevision,
    sourceFingerprint: record.sourceFingerprint,
    structureHash: record.structureHash,
    compileHash: record.compileHash,
    ...(shortfalls ? { shortfalls } : {}),
  };
}

function isConsumer(value: unknown): value is RevisionDeliveryManifest["consumer"] {
  return value === "preview" || value === "save" || value === "pdf";
}

function isRevision(value: unknown): value is number {
  return Number.isInteger(value) && Number(value) >= 0;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && Boolean(value);
}

function isSha256(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{64}$/iu.test(value);
}

/** Consumers may differ; the delivered candidate and measured revision may not. */
export function sameRevisionDelivery(
  left: RevisionDeliveryManifest,
  right: RevisionDeliveryManifest,
): boolean {
  return left.candidateId === right.candidateId &&
    left.revision === right.revision &&
    left.observedRevision === right.observedRevision &&
    left.sourceFingerprint === right.sourceFingerprint &&
    left.structureHash === right.structureHash &&
    left.compileHash === right.compileHash &&
    sameShortfalls(left.shortfalls, right.shortfalls);
}
