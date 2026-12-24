import type { PostingDelivery } from "../apply/apply-types.js";
import type { JdRequirement } from "../api/types.js";
import type { ResumeLibraryEntry } from "../resume/library/types.js";
import type {
  ApplicationStatus,
  TrackerSyncStatus,
} from "../tracker/types.js";
import type {
  ApplicationSummary,
  AssetReferenceState,
} from "./types.js";
import type { DeliveryResumeFile } from "../delivery-resume-files/types.js";

export interface JobRepositoryReference {
  id: string | null;
  title: string;
  /** Set for a job that is still saved: many postings share one title. */
  company?: string | null;
  state: AssetReferenceState;
}

export interface JobRepositoryApplication {
  id: string;
  jdId: string | null;
  resumeId: string | null;
  companyName: string;
  roleName: string;
  jdTitleSnapshot: string | null;
  resumeTitleSnapshot: string | null;
  status: ApplicationStatus;
  appliedAt: string | null;
  createdAt: string;
  syncStatus: TrackerSyncStatus;
}

export interface JobRepositoryJd {
  id: string;
  title: string;
  company: string | null;
  location: string | null;
  /** What it pays and how to apply, as the posting says it or as the user corrected it. */
  salary: string | null;
  delivery: PostingDelivery;
  archived: boolean;
  targetRole: string | null;
  sourceKind: import("../jd/source.js").JdSourceKind;
  sourceUrl: string | null;
  rawText: string;
  requirements: readonly JdRequirement[];
  syncStatus: TrackerSyncStatus;
  createdAt: string;
  updatedAt: string;
  targetedResumeIds: readonly string[];
  targetedResumeEntryIds: readonly string[];
  otherUsedResumes: readonly JobRepositoryReference[];
  applicationSummary: ApplicationSummary;
  applications: readonly JobRepositoryApplication[];
}

export type JobRepositoryResumeKind =
  | "targeted"
  | "generic"
  | "local_only"
  | "missing_jd";

export interface JobRepositoryResume {
  entry: ResumeLibraryEntry;
  resumeId: string | null;
  artifactId: string | null;
  kind: JobRepositoryResumeKind;
  primaryJd: JobRepositoryReference;
  appliedJds: readonly JobRepositoryReference[];
  applicationSummary: ApplicationSummary;
  applications: readonly JobRepositoryApplication[];
}

export interface JobRepositorySnapshot {
  jds: readonly JobRepositoryJd[];
  resumes: readonly JobRepositoryResume[];
  deliveryResumeFiles: readonly DeliveryResumeFile[];
}
