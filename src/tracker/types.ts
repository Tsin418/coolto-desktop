import type { ApplicationDeliveryMethod } from "./delivery-method.js";
import type { InterviewInput } from "./child-types.js";
import type { ApplicationOffer } from "./offer.js";

export type { ApplicationDeliveryMethod } from "./delivery-method.js";
export type { ApplicationOffer } from "./offer.js";

export const APPLICATION_STATUSES = [
  "applied",
  "screening",
  "interviewing",
  "offer",
  "rejected",
  "no_response",
] as const;

export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];
/** Said of a deleted application; any other failure to read one does not mean that it is gone. */
export const APPLICATION_GONE = "这条投递已不存在";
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
  /** Who the user is in touch with there: a recruiter, a headhunter or who referred them. */
  contact?: string | null;
  referralCode?: string | null;
  offer?: ApplicationOffer | null;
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
  contact?: string | null;
  referralCode?: string | null;
  idempotencyKey?: string;
  /** What had already happened; saved in the same transaction, so a record never lacks a part of it. */
  history?: ApplicationHistory;
}

/** An application brought in from a table: where it stands, one interview and a note. */
export interface ApplicationHistory {
  status: ApplicationStatus;
  interview: Pick<InterviewInput, "roundNumber" | "interviewType" | "scheduledAt" | "timezone" | "status"> | null;
  note: string;
  offer?: ApplicationOffer;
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
  /** Left out, each of these keeps what is stored. */
  contact?: string | null;
  referralCode?: string | null;
  offer?: ApplicationOffer | null;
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
  /** Set without a company, to tell this job from others of the same name. */
  hint?: string;
  savedAt?: string;
  url?: string;
  /** Only its company and title are known so far. */
  withoutText?: true;
}

/** The job of a review. */
export interface ApplicationJdReference extends Pick<ApplicationJdOption, "id" | "title" | "company"> {
  /** Not saved yet: it is created together with the application. */
  created?: true;
}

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
  /** The one the user marked as their first choice. */
  preferred?: true;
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
  jd: ApplicationJdReference | null;
  /** Null: the user sent no resume, or did not say which. */
  resume: ApplicationResumeReference | null;
  previousJd: ApplicationJdReference | null;
  previousResume: ApplicationResumeReference | null;
  /** Empty without a resume. */
  resumeContentHashSnapshot: string;
  duplicate: ApplicationDuplicateWarning | null;
  preparedAt: string;
}

/** A prepared delete; `job` names the bare job that would be deleted with it. */
export interface ApplicationDeleteHandle {
  id: string;
  job?: { title: string; company: string };
  /** That job stays, because the user wrote a message for it. */
  keptJob?: true;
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
