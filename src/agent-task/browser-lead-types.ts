import type { BoardProvider } from "../job-search/boards/board-address.js";

/** The recruiting systems whose published jobs can be read. */
export type JobScoutApiProvider = BoardProvider;
export interface BrowserLeadV1 {
  version: 1;
  id: string;
  ownerId: string;
  taskId: string;
  source: JobScoutApiProvider;
  sourceKey: string;
  externalId: string;
  dedupeKey: string;
  company: string;
  role: string;
  location: string;
  workplaceType: string | null;
  description: string;
  targetUrl: string;
  contentHash: string;
  sourceUpdatedAt: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  state: "new" | "changed" | "unchanged" | "closed";
  /** Set by the user; absent on leads saved by older versions. */
  dismissedAt?: string;
  savedJdId?: string;
}

export interface BrowserLeadEvaluationV1 {
  version: 1;
  id: string;
  ownerId: string;
  taskId: string;
  leadId: string;
  /** Posting content this score was given for; absent on evaluations saved by older versions. */
  leadContentHash?: string;
  runId: string;
  score: number;
  shortlisted: boolean;
  rationale: string;
  evidenceRefs: string[];
  createdAt: string;
}

export interface JobSourceCursorV1 {
  version: 1;
  ownerId: string;
  taskId: string;
  source: BrowserLeadV1["source"];
  sourceKey: string;
  fetchedAt: string;
  contentHash: string;
  jobCount: number;
}

export interface JobSourceListing {
  externalId: string;
  company: string;
  role: string;
  location: string;
  workplaceType: string | null;
  description: string;
  targetUrl: string;
  sourceUpdatedAt: string | null;
}
