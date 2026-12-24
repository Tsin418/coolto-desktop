import type { ResumeWorkspace } from "../workspace/types.js";
import type { ResumeGenerationStrategy } from "../source-strategy.js";

export type ResumeDraftCheckpointReason =
  | "generated"
  | "manual_edit"
  | "ai_change_accepted"
  | "restored";

export interface ResumeDraftCheckpoint {
  id: string;
  label: string;
  reason: ResumeDraftCheckpointReason;
  createdAt: string;
  workspace: ResumeWorkspace;
}

export interface ResumeDraftPendingChange {
  id: string;
  createdAt: string;
  summary: string;
  changedBulletIds: string[];
  /** What Reject returns to: the last text the user agreed to. */
  base: ResumeWorkspace;
  /** What the run that wrote `proposed` started from; later than `base` on top of an undecided change. */
  startedFrom?: { revision: number; contentHash: string };
  proposed: ResumeWorkspace;
}

export interface ResumeDraftCloudLink {
  resumeId: string;
  contentHash: string;
  syncedAt: string;
  syncedRevision: number;
  entityVersion?: number;
}

export interface ResumeDraftExperienceSyncState {
  evidenceFingerprint: string;
  status: "pending_approval" | "accepted" | "rejected" | "stale";
  approvalRequestId?: string;
  updatedAt: string;
}

export interface LocalResumeDraft {
  schemaVersion: "local-resume-draft-v1";
  artifactId: string;
  ownerId: string;
  conversationIds: string[];
  title: string;
  /** The user named this resume; the Agent's next edit must not put the job title back. */
  titleEdited?: boolean;
  createdAt: string;
  updatedAt: string;
  workspace: ResumeWorkspace;
  checkpoints: ResumeDraftCheckpoint[];
  pendingChange: ResumeDraftPendingChange | null;
  cloudLink: ResumeDraftCloudLink | null;
  experienceSync?: ResumeDraftExperienceSyncState;
}

export interface ResumeDraftArtifactReference {
  artifactId: string;
  checkpointId: string | null;
  title: string;
  createdAt: string;
  anchorMessageId?: string;
  revision?: number;
  workspaceStatus?: ResumeWorkspace["status"];
  generationReady?: boolean;
  pageCount?: number;
  usageRatio?: number;
  blockerCodes?: string[];
}

export interface ResumeDraftSummary {
  artifactId: string;
  title: string;
  jdId: string | null;
  jdTitle: string | null;
  /** Company of that job as it is saved now. */
  jdCompany?: string | null;
  targetRole: string | null;
  conversationIds: string[];
  updatedAt: string;
  checkpointCount: number;
  hasPendingChange: boolean;
  generationStrategy: ResumeGenerationStrategy;
  generationReady: boolean;
  /** One complete and correct page, although not at the standard. */
  usable?: boolean;
  cloudState: "local_only" | "synced" | "local_changes";
  cloudResumeId?: string | null;
  workspaceStatus: ResumeWorkspace["status"];
}

export interface ResumeDraftCodec {
  encode(value: string): Uint8Array;
  decode(value: Uint8Array): string;
}
