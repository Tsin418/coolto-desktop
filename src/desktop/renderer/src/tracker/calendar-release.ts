import { desktopApi } from "../lib/desktop-api";
import { translateFormat } from "../i18n/locale";

/** Interviews of the application that have an event in the system calendar. */
export async function linkedCalendarInterviews(applicationId: string): Promise<string[]> {
  try {
    return await desktopApi.calendar.linkedInterviews(applicationId);
  } catch {
    // Asking must not stand in the way of a delete; the next start drops a leftover link.
    return [];
  }
}

/** After a delete. Returns what the user still has to do by hand, if anything. */
export async function releaseCalendarEvents(
  applicationId: string, removeEvents: boolean,
): Promise<string | undefined> {
  let kept = 1;
  try {
    kept = (await desktopApi.calendar.releaseDeleted({ applicationId, removeEvents })).kept;
  } catch { /* the event is still there */ }
  return removeEvents && kept > 0
    ? translateFormat("有 {count} 个系统日历事件没能删除，请在日历应用里手动删除。", { count: kept })
    : undefined;
}
