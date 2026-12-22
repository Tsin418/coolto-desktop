import { sha256, stableStringify } from "../stable-snapshot.js";
import {
  RESUME_LAYOUT_TOLERANCE_PX,
  type ResumeCompileResult,
} from "../compiler-types.js";
import { ResumePdfExportError } from "../export/errors.js";
import {
  belowStandardShortfalls,
  isConfirmedBelowStandardLayout,
  isConfirmedLayoutShortfall,
  type ResumeShortfallCode,
} from "./below-standard-delivery.js";
import { resumeGenerationReadiness } from "./generation-readiness.js";
import type { ResumeStructure } from "../types.js";
import type { ResumeWorkspace } from "./types.js";
import type { RevisionDeliveryManifest } from "../export/types.js";
import { sameRevisionDelivery } from "./revision-delivery-manifest.js";
export type { RevisionDeliveryManifest } from "../export/types.js";
export { parseRevisionDeliveryManifest, sameRevisionDelivery } from
  "./revision-delivery-manifest.js";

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

/**
 * Freezes one current, mechanically qualified workspace for delivery. A below-standard one is
 * accepted only on request, and then the manifest names what it falls short of.
 */
export function createRevisionDeliveryManifest(
  workspace: ResumeWorkspace,
  consumer: RevisionDeliveryConsumer = "preview",
  options: { allowBelowStandard?: boolean } = {},
): RevisionDeliveryManifest {
  const readiness = resumeGenerationReadiness(workspace);
  const shortfalls = options.allowBelowStandard
    ? belowStandardShortfalls(workspace) : undefined;
  if (!readiness.ready && !shortfalls) {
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
    ...(shortfalls ? { shortfalls: Object.freeze(shortfalls) } : {}),
  });
}

/** Rejects a preview/save/PDF payload whose workspace moved after freezing. */
export function assertRevisionDeliveryCurrent(
  manifest: RevisionDeliveryManifest,
  workspace: ResumeWorkspace,
): void {
  const current = createRevisionDeliveryManifest(workspace, manifest.consumer, {
    allowBelowStandard: Boolean(manifest.shortfalls),
  });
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
  const failures = layoutGateFailures(current, input.manifest.shortfalls);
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

/**
 * The renderer's own verdict plus the hard one-page gates, same tolerance. Only failures the
 * user confirmed for this frozen revision are left out.
 */
function layoutGateFailures(
  result: ResumeCompileResult,
  shortfalls: readonly ResumeShortfallCode[] | undefined,
): string[] {
  const failures: string[] = result.violations.map((item) => item.code)
    .filter((code) => !isConfirmedLayoutShortfall(code, shortfalls));
  if (!result.qualified && !isConfirmedBelowStandardLayout(result, shortfalls)) {
    failures.push("layout_not_qualified");
  }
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
