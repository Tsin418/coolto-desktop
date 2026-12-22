import { belowStandardShortfalls, parseShortfallCodes } from
  "../../../resume/workspace/below-standard-delivery.js";
import {
  assertRevisionDeliveryCurrent,
  createRevisionDeliveryManifest,
  parseRevisionDeliveryManifest,
  sameRevisionDelivery,
} from "../../../resume/workspace/revision-delivery-contract.js";
import type { LocalResumeDraft } from "../../../resume/draft/types.js";
import type {
  ResumePdfExportResult,
  RevisionDeliveryManifest,
} from "../../../resume/export/types.js";
import type { ResumeWorkspace } from "../../../resume/workspace/types.js";
import type {
  ResumeDraftDetail,
  ResumeDraftExportPdfResult,
  ResumeDraftSaveInput,
} from "../../shared/types.js";
import { toResumeDraftDetail } from "./draft-view.js";

/** Save and export take the same input: one previewed revision, and what was confirmed. */
export type ResumeDraftDeliveryInput = ResumeDraftSaveInput;

/** The absolute save path stays in the host; the renderer only needs the file name. */
export function rendererExportResult(
  result: ResumePdfExportResult,
): ResumeDraftExportPdfResult {
  if (result.status !== "exported") return { status: result.status };
  const { status, filename, bytes, sha256, pageCount, embeddedFontNames } = result;
  return { status, filename, bytes, sha256, pageCount, embeddedFontNames: [...embeddedFontNames] };
}

/** Only a draft that may be delivered carries a manifest; a below-standard one names why. */
export function previewDetailFromDraft(draft: LocalResumeDraft): ResumeDraftDetail {
  const detail = toResumeDraftDetail(draft);
  if (!detail.generationReadiness.ready && !belowStandardShortfalls(draft.workspace)) {
    return detail;
  }
  return {
    ...detail,
    deliveryManifest: createRevisionDeliveryManifest(
      draft.workspace, "preview", { allowBelowStandard: true },
    ),
  };
}

export function deliveryManifestFor(
  workspace: ResumeWorkspace,
  consumer: "save" | "pdf",
  expected: RevisionDeliveryManifest | undefined,
): RevisionDeliveryManifest {
  if (!expected || expected.consumer !== "preview") {
    throw new Error("Resume delivery requires a preview delivery manifest");
  }
  const current = createRevisionDeliveryManifest(workspace, consumer, {
    allowBelowStandard: Boolean(expected.shortfalls),
  });
  assertRevisionDeliveryCurrent(expected, workspace);
  if (!sameRevisionDelivery(expected, current)) {
    throw new Error("Resume delivery is stale: preview version changed");
  }
  return current;
}

const INPUT_KEYS: Record<string, true> = {
  artifactId: true, expectedRevision: true, deliveryManifest: true, confirmedShortfalls: true,
};

export function parseDraftDeliveryInput(
  value: unknown,
  errorMessage: string,
): ResumeDraftDeliveryInput {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(errorMessage);
  }
  const record = value as Record<string, unknown>;
  const artifactId = record.artifactId;
  const expectedRevision = record.expectedRevision;
  if (
    Object.keys(record).some((key) => !INPUT_KEYS[key]) ||
    typeof artifactId !== "string" ||
    !artifactId.trim() ||
    typeof expectedRevision !== "number" ||
    !Number.isInteger(expectedRevision) ||
    expectedRevision < 0
  ) {
    throw new Error(errorMessage);
  }
  const deliveryManifest = parseRevisionDeliveryManifest(record.deliveryManifest);
  const confirmedShortfalls = parseShortfallCodes(record.confirmedShortfalls);
  return {
    artifactId: artifactId.trim(),
    expectedRevision,
    ...(deliveryManifest ? { deliveryManifest } : {}),
    ...(confirmedShortfalls ? { confirmedShortfalls } : {}),
  };
}
