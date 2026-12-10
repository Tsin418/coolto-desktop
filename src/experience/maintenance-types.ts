import type {
  ExperienceCategory,
  ExperienceDetail,
  ExperienceRevision,
  ExperienceUpdateInput,
} from "../api/types.js";

export type ExperienceProposalKind =
  | "create"
  | "update"
  | "archive"
  | "restore"
  | "delete"
  | "accept_server"
  | "reapply"
  | "save_as_new"
  | "restore_revision";

export interface ExperienceProposalSnapshot {
  id: string;
  category: ExperienceCategory;
  title: string;
  content: string;
  organization: string | null;
  role: string | null;
  location: string | null;
  startDate: string | null;
  endDate: string | null;
  tags: string[];
  resumeSectionKey: string | null;
  resumeSectionLabel: string | null;
  status: "active" | "archived";
  revisionId: string;
  revisionHash: string;
}

export interface ExperienceWriteProposal {
  id: string;
  kind: ExperienceProposalKind;
  experienceId: string;
  expectedEntityVersion: number | null;
  expectedLocalVersion: number | null;
  current: ExperienceProposalSnapshot | null;
  next: ExperienceProposalSnapshot | null;
  errorCode: string | null;
  preparedAt: string;
}

/** The Experience version an editor loaded: its body revision and last write. */
export interface ExperienceEditBase {
  revisionId: string | null;
  updatedAt: string;
}

/**
 * Field changes plus an optional base. With a base, prepare is rejected once the
 * Experience moved past it; callers without one (agent tools) merge as before.
 */
export interface ExperienceEditChanges extends ExperienceUpdateInput {
  base?: ExperienceEditBase;
}

export interface ExperiencePrepareUpdateRequest {
  experienceId: string;
  changes: ExperienceEditChanges;
}

export interface ExperienceHistoryPage {
  items: ExperienceRevision[];
  nextCursor: string | null;
  pendingRevision: ExperienceRevision | null;
  unavailable: boolean;
}

export interface ExperienceHistoryRequest {
  experienceId: string;
  cursor?: string;
}

export interface ExperiencePrepareRevisionRestoreRequest {
  experienceId: string;
  revisionId: string;
}

export interface ExperienceSyncIssueView {
  experienceId: string;
  status: "conflict" | "failed";
  action: "create" | "update" | "delete" | "transition";
  errorCode: string;
  serverVersion: number;
  serverDeleted: boolean;
  local: ExperienceDetail;
  server: ExperienceDetail | null;
}

export interface ExperienceExecutionResult {
  experience: ExperienceDetail | null;
  removedLocal: boolean;
}
