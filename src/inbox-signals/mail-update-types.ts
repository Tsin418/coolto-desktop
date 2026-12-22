import type { InterviewInput, InterviewRound, InterviewType } from "../tracker/child-types.js";
import type { ApplicationStatus } from "../tracker/types.js";

export const MAIL_CHANGES = [
  "application_confirmed", "screening", "interview_invited", "interview_changed",
  "interview_canceled", "offer", "rejected",
] as const;
export type MailChange = typeof MAIL_CHANGES[number];

/** What the Agent read in a mail the user gave it. Every text is checked against that mail. */
export interface MailUpdateInput {
  applicationRef: string;
  change: MailChange;
  evidenceQuotes: string[];
  interview?: {
    interviewRef?: string;
    interviewType?: InterviewType;
    roundNumber?: number;
    startsAt?: string;
    timeQuote?: string;
    timezone?: string;
    timezoneQuote?: string;
    durationMinutes?: number;
    locationOrLink?: string;
    interviewer?: string;
  };
}

export type MailUpdateNote = "zone_not_stated" | "time_passed" | "company_not_named";

export interface MailUpdateView {
  id: string;
  applicationId: string;
  companyName: string;
  roleName: string;
  evidenceQuotes: string[];
  currentStatus: ApplicationStatus;
  statusPath: ApplicationStatus[];
  clearPendingConfirmation: boolean;
  interview: { current: InterviewRound | null; next: InterviewInput; timeQuote: string | null } | null;
  notes: MailUpdateNote[];
}

export interface MailApplicationMatch {
  applicationRef: string;
  companyName: string;
  roleName: string;
  status: ApplicationStatus;
  appliedAt: string | null;
  pendingConfirmation: boolean;
  /** The mail contains this company's name. */
  namedInMail: boolean;
  interviews: {
    interviewRef: string; roundNumber: number; interviewType: InterviewType;
    startsAt: string | null; timezone: string; status: InterviewRound["status"];
  }[];
}
