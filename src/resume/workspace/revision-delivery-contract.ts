import { sha256, stableStringify } from "../stable-snapshot.js";
import {
  RESUME_LAYOUT_TOLERANCE_PX,
  type ResumeCompileResult,
} from "../compiler-types.js";
import { ResumePdfExportError } from "../export/errors.js";
import { resumeGenerationReadiness } from "./generation-readiness.js";
import type { ResumeStructure } from "../types.js";
import type { ResumeWorkspace } from "./types.js";
import type { RevisionDeliveryManifest } from "../export/types.js";
export type { RevisionDeliveryManifest } from "../export/types.js";

export type RevisionDeliveryConsumer = "preview" | "save" | "pdf";

export interface RevisionDeliveryFrozenPayload {
  readonly manifest: RevisionDeliveryManifest;
  readonly candidateId: string | undefined;
  readonly candidateRevision: number | undefined;
  readonly structure: ResumeStructure;
  readonly observedCompileResult: ResumeCompileResult;
}

export interface RevisionDeliveryPayload extends RevisionDeliveryFrozenPayload {
  readonly currentCompileResult: ResumeCompileResult;
}

/** Freezes one current, mechanically qualified workspace for delivery. */
export function createRevisionDeliveryManifest(
  workspace: ResumeWorkspace,
  consumer: RevisionDeliveryConsumer = "preview",
): RevisionDeliveryManifest {
  const readiness = resumeGenerationReadiness(workspace);
  if (!readiness.ready) {
    throw new Error(
      `Resume delivery requires current mechanical readiness: ${readiness.blockers
        .map((blocker) => blocker.code)
        .join(", ") || "measurement is not current"}`,
    );
  }
  const observedRevision = workspace.compileObservedRevision;
  if (observedRevision === undefined || observedRevision !== workspace.revision) {
    throw new Error("Resume delivery requires a current compile measurement for this revision");
  }
  return Object.freeze({
    consumer,
    candidateId: workspace.candidateId,
    revision: workspace.revision,
    observedRevision,
    sourceFingerprint: workspace.sourceSnapshot.sourceFingerprint,
    structureHash: sha256(stableStringify(workspace.structure)),
    compileHash: mechanicalCompileHash(workspace.compileResult),
  });
}

/** Rejects a preview/save/PDF payload whose workspace moved after freezing. */
export function assertRevisionDeliveryCurrent(
  manifest: RevisionDeliveryManifest,
  workspace: ResumeWorkspace,
): void {
  const current = createRevisionDeliveryManifest(workspace, manifest.consumer);
  if (sameRevisionDelivery(manifest, current)) return;
  throw new Error(
    "Resume delivery is stale: candidate, revision, source, structure, or compile measurement changed",
  );
}

const STALE_PAYLOAD_MESSAGE =
  "Resume delivery is stale: candidate, revision, structure, or compile measurement changed";

/**
 * Rejects a product PDF payload whose candidate, revision, structure or stored
 * measurement moved after freezing. Needs no fresh compile, so callers can run
 * it before opening any dialog.
 */
export function assertRevisionDeliveryFrozenCurrent(
  input: RevisionDeliveryFrozenPayload,
): void {
  if (
    input.candidateId !== input.manifest.candidateId ||
    input.candidateRevision !== input.manifest.revision ||
    sha256(stableStringify(input.structure)) !== input.manifest.structureHash ||
    mechanicalCompileHash(input.observedCompileResult) !== input.manifest.compileHash
  ) {
    throw new Error(STALE_PAYLOAD_MESSAGE);
  }
}

/**
 * Rejects a product PDF payload whose frozen revision moved, whose fresh
 * export-time measurement is not a rendering of that same revision, or whose
 * fresh measurement fails the one-page gates. On the same display the fresh
 * measurement must reproduce the stored one exactly. The display environment
 * (viewport size, devicePixelRatio) is not revision identity: on another
 * display measurements may drift within the same rendering contract, and the
 * fresh measurement must pass the gates by itself.
 */
export function assertRevisionDeliveryPayloadCurrent(
  input: RevisionDeliveryPayload,
): void {
  assertRevisionDeliveryFrozenCurrent(input);
  const current = input.currentCompileResult;
  const observed = input.observedCompileResult;
  if (
    mechanicalCompileHash(current) !== input.manifest.compileHash &&
    (stableStringify(current.viewport) === stableStringify(observed.viewport) ||
      stableStringify(renderingContract(current)) !==
        stableStringify(renderingContract(observed)))
  ) {
    throw new Error(STALE_PAYLOAD_MESSAGE);
  }
  const failures = layoutGateFailures(current);
  if (failures.length) {
    throw new ResumePdfExportError(
      "resume_pdf_layout_failed",
      `当前简历尚不能导出：导出时重新测量的版面未通过单页门槛（${failures.join("、")}）`,
    );
  }
}

/** What must be identical between the stored and the export-time measurement. */
function renderingContract(result: ResumeCompileResult): unknown {
  return {
    templateId: result.templateId,
    profileVersion: result.profileVersion,
    profileHash: result.profileHash,
    effectiveTargetBand: result.effectiveTargetBand,
    bulletIds: result.bullets.map((bullet) => bullet.bulletId),
  };
}

/** The renderer's own verdict plus the hard one-page gates, same tolerance. */
function layoutGateFailures(result: ResumeCompileResult): string[] {
  const failures: string[] = result.violations.map((item) => item.code);
  if (!result.qualified) failures.push("layout_not_qualified");
  if (!result.fontsReady) failures.push("font_unavailable");
  if (result.pageCount > 1) failures.push("multiple_pages");
  if (!(result.pageCount >= 1)) failures.push("invalid_page_geometry");
  if (!(result.overflowPx <= RESUME_LAYOUT_TOLERANCE_PX)) {
    failures.push("page_overflow");
  }
  return [...new Set(failures)];
}

/**
 * Binds the stored measurement of a revision exactly. Excludes observation
 * timestamps and test-only fixture labels. A fresh export-time result must match
 * it on the same display; on another display the rendering contract applies.
 */
export function mechanicalCompileHash(result: ResumeCompileResult): string {
  const {
    fixtureId: _fixtureId,
    observedAt: _observedAt,
    ...mechanical
  } = result;
  return sha256(stableStringify(mechanical));
}

const DELIVERY_MANIFEST_KEYS: Record<string, true> = { consumer: true, candidateId: true, revision: true, observedRevision: true, sourceFingerprint: true, structureHash: true, compileHash: true };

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
  return {
    consumer: record.consumer,
    candidateId: record.candidateId,
    revision: record.revision,
    observedRevision: record.observedRevision,
    sourceFingerprint: record.sourceFingerprint,
    structureHash: record.structureHash,
    compileHash: record.compileHash,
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
    left.compileHash === right.compileHash;
}
