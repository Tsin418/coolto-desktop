export type CalendarAuthorizationStatus =
  | "not_determined"
  | "write_only"
  | "full_access"
  | "denied"
  | "restricted"
  | "unavailable";

export interface CalendarEventDraft {
  sourceId: string;
  title: string;
  startAt: string;
  endAt: string;
  timezone: string;
  location: string | null;
  meetingUrl: string | null;
  notes: string;
  deepLink: string;
  alarmOffsetsMinutes: number[];
}

export interface CalendarLink {
  applicationId: string;
  interviewId: string;
  eventIdentifier: string;
  calendarIdentifier: string | null;
  eventFingerprint: string;
  createdAt: string;
  updatedAt: string;
}

export interface CalendarLinkRepository {
  get(interviewId: string): Promise<CalendarLink | null>;
  list(): Promise<CalendarLink[]>;
  upsert(link: CalendarLink): Promise<void>;
  remove(interviewId: string): Promise<void>;
  clearAll(): Promise<void>;
}

export interface CalendarStatusView {
  supported: boolean;
  authorization: CalendarAuthorizationStatus;
  canCreate: boolean;
  canModify: boolean;
  message: string;
}

export interface CalendarSyncResult {
  outcome:
    | "created"
    | "updated"
    | "canceled"
    | "unchanged"
    | "permission_required"
    | "blocked";
  message: string;
  requiredAccess?: "write_only" | "full_access";
}

/** What happened to the system calendar events of interviews that were deleted. */
export interface CalendarReleaseResult {
  removed: number;
  /** Events still in the calendar: the user chose so, or they could not be removed. */
  kept: number;
}

export type CalendarBlockedReason =
  | "permission_denied"
  | "permission_restricted"
  | "platform_unavailable"
  | "invalid_interview"
  | "invalid_link";

export type CalendarSyncPlan =
  | { kind: "none"; reason: "not_scheduled" | "not_linked" | "unchanged" }
  | { kind: "request_write_only"; draft: CalendarEventDraft }
  | { kind: "create"; draft: CalendarEventDraft }
  | {
      kind: "request_full_access";
      reason: "update" | "cancel";
      link: CalendarLink;
      draft?: CalendarEventDraft;
    }
  | { kind: "update"; link: CalendarLink; draft: CalendarEventDraft }
  | { kind: "cancel"; link: CalendarLink }
  | { kind: "blocked"; reason: CalendarBlockedReason; message: string };
