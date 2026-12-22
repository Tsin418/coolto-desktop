export const APPLICATION_STATUSES = [
  "applied",
  "screening",
  "interviewing",
  "offer",
  "rejected",
  "no_response",
] as const;

export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];
export type ApplicationDeliveryMethod =
  | "form_fill"
  | "email_fill"
  | "manual"
  | "other";
export type ApplicationSource = "manual" | "browser" | "email" | "other";
export type TrackerSyncStatus = "clean" | "pending" | "conflict" | "failed";

export interface ApplicationRecord {
  id: string;
  jdId: string | null;
  resumeId: string | null;
  companyName: string;
  roleName: string;
  jdTitleSnapshot: string | null;
  resumeTitleSnapshot: string | null;
  resumeContentHashSnapshot: string | null;
  deliveryMethod: ApplicationDeliveryMethod;
  targetUrl: string | null;
  appliedAt: string | null;
  status: ApplicationStatus;
  pendingConfirmation: boolean;
  source: ApplicationSource;
  dedupeKey: string | null;
  companyBusiness: string | null;
  roleSummary: string | null;
  companyCulture: string | null;
  rejectionReason: string | null;
  entityVersion: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  syncStatus: TrackerSyncStatus;
}

export interface ApplicationCreateInput {
  jdId?: string | null;
  resumeId?: string | null;
  companyName: string;
  roleName: string;
  jdTitleSnapshot?: string | null;
  resumeTitleSnapshot?: string | null;
  resumeContentHashSnapshot?: string | null;
  deliveryMethod: ApplicationDeliveryMethod;
  targetUrl?: string | null;
  appliedAt?: string | null;
  pendingConfirmation?: boolean;
  source?: ApplicationSource;
  dedupeKey?: string | null;
  companyBusiness?: string | null;
  roleSummary?: string | null;
  companyCulture?: string | null;
  idempotencyKey?: string;
}

export interface ApplicationUpdateInput {
  jdId: string | null;
  resumeId: string | null;
  resumeContentHashSnapshot?: string | null;
  companyName: string;
  roleName: string;
  deliveryMethod: ApplicationDeliveryMethod;
  targetUrl: string | null;
  appliedAt: string | null;
  pendingConfirmation: boolean;
  companyBusiness: string | null;
  roleSummary: string | null;
  companyCulture: string | null;
  rejectionReason: string | null;
}

export interface ApplicationTransitionInput {
  toStatus: ApplicationStatus;
  occurredAt?: string | null;
  reason?: string | null;
}

export interface ApplicationListOptions {
  status?: ApplicationStatus;
  query?: string;
  jdId?: string;
  resumeId?: string;
  cursor?: string;
  limit?: number;
}

export interface ApplicationListResult {
  items: ApplicationRecord[];
  nextCursor: string | null;
}

export interface ApplicationReferenceOption {
  id: string;
  title: string;
}

export interface ApplicationResumeOption extends ApplicationReferenceOption {
  /** The job a tailored resume was written for: null once deleted, absent for a general resume. */
  targetJdTitle?: string | null;
}

export interface ApplicationReferenceOptions {
  jds: ApplicationReferenceOption[];
  resumes: ApplicationResumeOption[];
}

export interface ApplicationDuplicateWarning {
  count: number;
  latestStatus: ApplicationStatus;
  latestAppliedAt: string | null;
}

export interface ApplicationWriteProposal {
  id: string;
  kind: "create" | "relation_correction";
  applicationId: string | null;
  companyName: string;
  roleName: string;
  jd: ApplicationReferenceOption;
  resume: ApplicationReferenceOption;
  previousJd: ApplicationReferenceOption | null;
  previousResume: ApplicationReferenceOption | null;
  resumeContentHashSnapshot: string;
  duplicate: ApplicationDuplicateWarning | null;
  preparedAt: string;
}

export interface ApplicationTombstone {
  id: string;
  entityVersion: number;
  deletedAt: string;
  syncStatus: TrackerSyncStatus;
}

export type {
  ApplicationNote,
  ApplicationStatusEvent,
  InterviewRound,
  Reminder,
} from "./child-types.js";
