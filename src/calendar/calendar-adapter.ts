import type {
  CalendarAuthorizationStatus,
  CalendarEventDraft,
} from "./calendar-types.js";

export interface CalendarEventIdentity {
  eventIdentifier: string;
  calendarIdentifier: string | null;
}

/**
 * What the native bridge answers when a linked event is gone, e.g. the user deleted
 * it in Calendar.app. Must equal the text in native/coolto-core/src/calendar_bridge.m.
 */
export const CALENDAR_EVENT_MISSING = "系统日历事件不存在或不可读取";

export function isCalendarEventMissing(error: unknown): boolean {
  return error instanceof Error && error.message === CALENDAR_EVENT_MISSING;
}

export interface CalendarAdapter {
  authorizationStatus(): Promise<CalendarAuthorizationStatus>;
  requestAccess(level: "write_only" | "full_access"):
    Promise<CalendarAuthorizationStatus>;
  createEvent(draft: CalendarEventDraft): Promise<CalendarEventIdentity>;
  updateEvent(
    eventIdentifier: string,
    draft: CalendarEventDraft,
  ): Promise<CalendarEventIdentity>;
  cancelEvent(eventIdentifier: string): Promise<void>;
  openSystemSettings(): Promise<void>;
}
