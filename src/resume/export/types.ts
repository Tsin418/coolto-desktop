import type { ResumeCompileResult } from "../compiler-types.js";
import type { ResumeStructure } from "../types.js";
import type { ResumeShortfallCode } from "../workspace/below-standard-delivery.js";

export type ResumePdfExportSourceInput =
  | {
      source: "candidate";
      candidateId: string;
      expectedRevision: number;
      title: string;
    }
  | {
      source: "published";
      resumeId: string;
      title?: string;
    };
export interface RevisionDeliveryManifest {
  readonly consumer: "preview" | "save" | "pdf";
  readonly candidateId: string;
  readonly revision: number;
  readonly observedRevision: number;
  readonly sourceFingerprint: string;
  readonly structureHash: string;
  readonly compileHash: string;
  /** Present only on a below-standard revision: what the user has to confirm. */
  readonly shortfalls?: readonly ResumeShortfallCode[];
}

export interface ResolvedResumePdfSource {
  source: ResumePdfExportSourceInput["source"];
  title: string;
  structure: ResumeStructure;
  candidateId?: string;
  candidateRevision?: number;
  resumeId?: string;
  contentHash?: string;
}

export interface ResumePdfExportApprovalPayload
  extends Omit<ResolvedResumePdfSource, "structure"> {
  proposalId: string;
  suggestedFilename: string;
  structureHash: string;
  structure: ResumeStructure;
  compileResult: ResumeCompileResult;
  /** Frozen identity shared by the production preview/save/PDF boundary. */
  deliveryManifest?: RevisionDeliveryManifest;
}

export interface ResumePdfCompilation {
  result: ResumeCompileResult;
  pdf: Uint8Array;
  /** PNG of the compiled page, only when the caller asked for one. */
  screenshot?: Uint8Array;
}

export interface ResumePdfCompiler {
  compile(structure: ResumeStructure): Promise<ResumeCompileResult>;
  /** Prints only a qualified page, unless the caller checks the measurement itself. */
  compileForPdf(
    structure: ResumeStructure,
    fixtureId?: string,
    captureScreenshot?: boolean,
    allowUnqualified?: boolean,
  ): Promise<ResumePdfCompilation>;
}

export type ResumePdfExportResult =
  | { status: "cancelled" }
  | {
      status: "exported";
      filePath: string;
      filename: string;
      bytes: number;
      sha256: string;
      pageCount: number;
      embeddedFontNames: string[];
    };

export interface ResumePdfExportGateway {
  exportPdf(
    payload: ResumePdfExportApprovalPayload,
    signal?: AbortSignal,
  ): Promise<ResumePdfExportResult>;
}
