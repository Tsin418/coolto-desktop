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
  /** An uploaded original resume file sent instead of a library Resume; never set together with resumeId. */
  resumeFileId?: string | null;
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
  resumeFileId?: string | null;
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
  /** Left out: an application that used a file keeps it, unless resumeId is set. */
  resumeFileId?: string | null;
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
  /** Corrects a status that was set by mistake: any other status is allowed, history keeps both. */
  correction?: true;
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

export interface ApplicationJdOption extends ApplicationReferenceOption {
  /** Put away in the job library: offered only where an application already names it. */
  archived?: true;
  /** Tells the same role at two companies apart; absent when the job names no company. */
  company?: string;
}

/** The job of a review. */
export type ApplicationJdReference = Omit<ApplicationJdOption, "archived">;

export interface ApplicationResumeOption extends ApplicationReferenceOption {
  /** The job a tailored resume was written for: null once deleted, absent for a general resume. */
  targetJdTitle?: string | null;
  targetJdCompany?: string;
  /** The user saved it knowing that it is below standard. */
  belowStandard?: boolean;
}

/** An original resume file the user uploaded, as the form offers it. */
export interface ApplicationFileOption extends ApplicationReferenceOption {
  type: "pdf" | "docx";
}

export interface ApplicationReferenceOptions {
  jds: ApplicationJdOption[];
  resumes: ApplicationResumeOption[];
  files?: ApplicationFileOption[];
}

/** The resume of a review: `file` marks an uploaded original instead of a library Resume. */
export interface ApplicationResumeReference extends ApplicationReferenceOption {
  file?: true;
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
  jd: ApplicationJdReference;
  resume: ApplicationResumeReference;
  previousJd: ApplicationJdReference | null;
  previousResume: ApplicationResumeReference | null;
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
