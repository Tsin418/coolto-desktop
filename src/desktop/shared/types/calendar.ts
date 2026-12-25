import type {
  CalendarReleaseResult,
  CalendarStatusView,
  CalendarSyncResult,
} from "../../../calendar/calendar-types.js";

export interface CalendarInterviewRequest {
  applicationId: string;
  interviewId: string;
}

export interface CalendarDesktopApi {
  status(): Promise<CalendarStatusView>;
  requestAccess(level: "write_only" | "full_access"): Promise<CalendarStatusView>;
  syncInterview(input: CalendarInterviewRequest): Promise<CalendarSyncResult>;
  openSystemSettings(): Promise<void>;
  /** Asks where to save an .ics file of the interview. */
  saveInterviewFile(input: CalendarInterviewRequest): Promise<{ outcome: "saved" | "canceled" }>;
  /** Hands an .ics file of the interview to the default calendar app. */
  openInterviewFile(input: CalendarInterviewRequest): Promise<void>;
  /** The application's interviews that have an event in the system calendar; `since`: written there after that time. */
  linkedInterviews(applicationId: string, since?: string): Promise<string[]>;
  /** After a delete: removes the events of interviews that are gone, and their links. */
  releaseDeleted(input: {
    applicationId: string; removeEvents: boolean;
  }): Promise<CalendarReleaseResult>;
  onOpenInterview(listener: (input: {
    applicationId: string;
    interviewId: string;
  }) => void): () => void;
}

export type { CalendarReleaseResult, CalendarStatusView, CalendarSyncResult };
