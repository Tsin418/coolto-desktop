import type { InterviewInput, InterviewRound, InterviewType, Reminder } from "../tracker/child-types.js";
import type { ApplicationStatus } from "../tracker/types.js";

export const MAIL_CHANGES = [
  "application_confirmed", "screening", "interview_invited", "interview_changed",
  "interview_canceled", "interview_completed", "offer", "rejected", "no_response", "deadline_only",
] as const;
export type MailChange = typeof MAIL_CHANGES[number];

/** What was read in a mail, a text message, a chat or the user's own words. Every text is checked against them. */
export interface MailUpdateInput {
  /** The saved application, or `newApplication`. */
  applicationRef?: string;
  /** Applied for elsewhere and not recorded yet. */
  newApplication?: NewApplicationNames;
  change: MailChange;
  evidenceQuotes: string[];
  interview?: MailInterviewInput;
  /** The round that took place; it is marked as done together with the change. */
  finishedInterviewRef?: string;
  /** The saved interview the same news calls off, beside what it arranges. Set by the notice dialog only. */
  canceledInterviewRef?: string;
  /** Something the user has to do by a certain time: finish a test, answer an offer, send papers. */
  deadline?: MailDeadlineInput;
  /** A page the user is asked to book the time on, kept as a task. Never filled in by the Agent. */
  booking?: MailBookingInput;
}

export interface MailBookingInput {
  link: string;
  title: string;
  /** The last moment to book, `YYYY-MM-DD` or with a clock time, on this computer's clock. */
  dueAt?: string;
}

export interface MailBooking {
  title: string;
  link: string;
  dueAt: string | null;
  dueText: string | null;
  remindAt: string;
  remindText: string;
}

export interface NewApplicationNames { companyName: string; roleName: string }

export interface MailInterviewInput {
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
  /** The words ask the user to pick a time. */
  | "time_not_set"
  | "bookings_left"
  | "weekday_differs" | "date_unclear" | "clock_unclear" | "zone_unclear" | "several_times"
  /** "Tomorrow" in a message that does not say when it was sent. */
  | "day_from_today"
  | "deadline_passed" | "bulk_mail" | "asks_for_payment" | "instructions_in_mail";

/** Where the facts come from: a whole mail, another message somebody sent, or what the user says. */
export type NoticeSource = "mail" | "message" | "user";

export interface MailUpdateView {
  id: string;
  /** Null until a new application is saved. */
  applicationId: string | null;
  companyName: string;
  roleName: string;
  source: NoticeSource;
  evidenceQuotes: string[];
  currentStatus: ApplicationStatus;
  statusPath: ApplicationStatus[];
  clearPendingConfirmation: boolean;
  interview: { current: InterviewRound | null; next: InterviewInput; timeQuote: string | null } | null;
  finished: InterviewRound | null;
  /** Called off along with the change. */
  calledOff?: InterviewRound;
  deadline: MailDeadline | null;
  booking?: MailBooking;
  /** Tasks of booking a time that the saved interview settles. */
  booked?: Reminder[];
  /** Interviews with others at about the same time, as the card shows them. */
  clashes: string[];
  notes: MailUpdateNote[];
  /** The zone of this computer, for the lines that say what a time of another zone is here. */
  deviceZone?: string;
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
  /** Not done yet, on the clock of this computer. */
  reminders: { title: string; remindAt: string }[];
}
