import type { InterviewInput, InterviewRound, InterviewType } from "../tracker/child-types.js";
import type { ApplicationStatus } from "../tracker/types.js";

export const MAIL_CHANGES = [
  "application_confirmed", "screening", "interview_invited", "interview_changed",
  "interview_canceled", "offer", "rejected", "deadline_only",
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
  /** Something the user has to do by a certain time: finish a test, answer an offer, send papers. */
  deadline?: MailDeadlineInput;
}

export interface MailDeadlineInput {
  title: string;
  /** `YYYY-MM-DD`, or with a clock time. */
  dueAt: string;
  timeQuote: string;
  timezone?: string;
  timezoneQuote?: string;
}

export interface MailDeadline {
  title: string;
  /** The end of that day when the mail names no clock time. */
  dueAt: string;
  /** The day, or the time with its zone, as the card shows it. */
  dueText: string;
  remindAt: string;
  remindText: string;
}

export type MailUpdateNote =
  | "zone_not_stated" | "time_passed" | "company_not_named" | "several_applications"
  /** The Agent kept a time the host reads differently in the mail. */
  | "time_differs" | "place_not_in_mail" | "not_compared"
  | "weekday_differs" | "date_unclear" | "clock_unclear" | "zone_unclear" | "several_times"
  | "deadline_passed" | "bulk_mail" | "asks_for_payment" | "instructions_in_mail";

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
  deadline: MailDeadline | null;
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
  /** The mail contains this role, which tells two applications to one company apart. */
  roleInMail: boolean;
  interviews: {
    interviewRef: string; roundNumber: number; interviewType: InterviewType;
    startsAt: string | null; timezone: string; status: InterviewRound["status"];
  }[];
}
