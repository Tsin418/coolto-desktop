import type { ResumeCompileResult } from "../../../resume/compiler-types.js";
import type { ResumeDraftSummary } from "../../../resume/draft/types.js";
import type {
  ResumePdfExportResult,
  RevisionDeliveryManifest,
} from "../../../resume/export/types.js";
import type { ResumeStructure } from "../../../resume/types.js";
import type { ResumeShortfallCode } from
  "../../../resume/workspace/below-standard-delivery.js";
import type { ResumeWorkspaceStatus } from "../../../resume/workspace/types.js";
import type {
  ResumeGenerationBlocker,
} from "../../../resume/workspace/generation-readiness.js";
import type {
  ApplicationCreateInput,
  ApplicationTransitionInput,
  ApplicationUpdateInput,
} from "../../../tracker/types.js";

export interface ResumeDraftCheckpointView {
  id: string;
  label: string;
  reason: string;
  createdAt: string;
  revision: number;
}

export interface ResumeDraftQualityView {
  pageUsageRatio: number;
  minimumBulletTailRatio: number | null;
  minimumBulletTailTargetRatio: number | null;
  factIntegrity: "passed" | "needs_review" | "failed";
  jdCoverage: { covered: number; total: number; ratio: number } | null;
}

export interface ResumeDraftDetail extends ResumeDraftSummary {
  revision: number;
  structure: ResumeStructure;
  compileResult: ResumeCompileResult;
  workspaceStatus: ResumeWorkspaceStatus;
  quality: ResumeDraftQualityView;
  generationReadiness: {
    ready: boolean;
    blockers: ResumeGenerationBlocker[];
    warnings: ResumeGenerationBlocker[];
  };
  checkpoints: ResumeDraftCheckpointView[];
  pendingChange: {
    id: string;
    summary: string;
    changedBulletIds: string[];
    createdAt: string;
  } | null;
  deliveryManifest?: RevisionDeliveryManifest;
}

export interface ResumeDraftExportPdfInput {
  artifactId: string;
  expectedRevision: number;
  deliveryManifest?: RevisionDeliveryManifest;
  /** The manifest's shortfalls, sent only after the user confirmed exactly these. */
  confirmedShortfalls?: readonly ResumeShortfallCode[];
}

export interface ResumeDraftSaveInput {
  artifactId: string;
  expectedRevision: number;
  deliveryManifest?: RevisionDeliveryManifest;
  /** The manifest's shortfalls, sent only after the user confirmed exactly these. */
  confirmedShortfalls?: readonly ResumeShortfallCode[];
}

/** Renderer-facing export result: the host keeps the absolute path; only the file name crosses IPC. */
export type ResumeDraftExportPdfResult =
  | Extract<ResumePdfExportResult, { status: "cancelled" }>
  /** Nothing was written: the layout changed since the draft was measured, and it is measured anew. */
  | { status: "remeasured" }
  | Omit<Extract<ResumePdfExportResult, { status: "exported" }>, "filePath">;

export interface CloudResumePreview {
  resumeId: string;
  title: string;
  contentHash: string;
  updatedAt: string;
  structure: ResumeStructure;
}

export interface ResumeDraftEditInput {
  artifactId: string;
  target:
    | { type: "bullet"; bulletId: string }
    | { type: "raw_text"; itemId: string };
  text: string;
  createCheckpoint?: boolean;
}

export interface ResumeDraftFitInput {
  artifactId: string;
  expectedRevision: number;
}

export interface ResumeDraftLineSpacingInput extends ResumeDraftFitInput {
  scalePercent: number;
  /** Left out, the text keeps its size. */
  textSizePercent?: number;
}

export interface ResumeDraftRestoreInput {
  artifactId: string;
  checkpointId: string;
}

export interface LibraryArchiveInput {
  resumeId: string;
  archive: boolean;
}

export interface ApplicationUpdateRequest {
  applicationId: string;
  changes: ApplicationUpdateInput;
}

export interface ApplicationTransitionRequest {
  applicationId: string;
  transition: ApplicationTransitionInput;
}

export interface ApplicationPrepareUpdateRequest {
  applicationId: string;
  changes: ApplicationUpdateInput;
}

export type ApplicationPrepareCreateRequest = ApplicationCreateInput;
