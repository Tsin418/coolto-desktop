import type { InterviewRound, Reminder } from "../tracker/child-types.js";
import { interviewClashes } from "../tracker/interview-clash.js";
import type { ApplicationRecord } from "../tracker/types.js";
import { isTerminalApplicationStatus } from "../tracker/application-status.js";
import { isIanaTimeZone, resolveInstant, wallTimeOf } from "../tracker/zoned-instant.js";
import { addDays } from "./mail-date-words.js";
import type { TrackerReferences } from "./tracker-references.js";

/** One thing the user has to be at or to do, as the Agent reads it out. */
export interface ScheduleEntry {
  kind: "interview" | "reminder";
  applicationRef: string;
  companyName: string;
  roleName: string;
  /** On the clock of `timezone`; null for an interview whose time is not known yet. */
  at: string | null;
  timezone: string;
  /** The same time on this computer, when that is another zone. */
  localTime?: string;
  title?: string;
  interviewRef?: string;
  roundNumber?: number;
  interviewType?: InterviewRound["interviewType"];
  /** Its time has gone and nothing was recorded since. */
  passed?: true;
}

export interface ScheduleSource {
  applications: readonly ApplicationRecord[];
  interviews: readonly InterviewRound[];
  reminders: readonly Reminder[];
}

/** Everything from today on for so many days, with what is overdue and interviews without a time. */
export function trackerSchedule(
  source: ScheduleSource, input: { days: number; now: number; deviceZone: string; references: TrackerReferences },
): ScheduleEntry[] {
  const { now, deviceZone, references } = input;
  const today = wallTimeOf(new Date(now).toISOString(), deviceZone).slice(0, 10);
  const until = addDays(today, input.days);
  const dayOf = (instant: number): string => wallTimeOf(new Date(instant).toISOString(), deviceZone).slice(0, 10);
  const applications = new Map(source.applications.filter((item) => !item.deletedAt).map((item) => [item.id, item]));
  const entries: { instant: number; entry: ScheduleEntry }[] = [];
  const add = (applicationId: string, instant: number, build: () => Partial<ScheduleEntry> & Pick<ScheduleEntry, "kind">): void => {
    const application = applications.get(applicationId);
    if (!application) return;
    const { companyName, roleName } = application;
    entries.push({ instant, entry: {
      applicationRef: references.application(applicationId), companyName, roleName,
      at: null, timezone: deviceZone, ...build(), ...Number.isFinite(instant) && instant < now ? { passed: true } : {},
    } });
  };
  for (const round of source.interviews) {
    const status = applications.get(round.applicationId)?.status;
    if (round.status !== "scheduled" || !status || status !== "offer" && isTerminalApplicationStatus(status)) continue;
    const instant = round.scheduledAt ? resolveInstant(round.scheduledAt, round.timezone) : Number.NaN;
    if (Number.isFinite(instant) && dayOf(instant) >= until) continue;
    const zoned = Number.isFinite(instant) && isIanaTimeZone(round.timezone);
    const at = zoned ? clock(instant, round.timezone) : null;
    const local = zoned ? clock(instant, deviceZone) : null;
    add(round.applicationId, instant, () => ({
      kind: "interview", interviewRef: references.interview(round.id), at, timezone: round.timezone,
      roundNumber: round.roundNumber, interviewType: round.interviewType,
      ...local && local !== at ? { localTime: local } : {},
    }));
  }
  for (const reminder of source.reminders) {
    const instant = Date.parse(reminder.remindAt);
    // One that was shown today may still be open; an older one was seen.
    const open = reminder.status === "scheduled" || reminder.status === "delivered" && dayOf(instant) >= today;
    if (!open || dayOf(instant) >= until) continue;
    add(reminder.applicationId, instant, () => ({ kind: "reminder", title: reminder.title, at: clock(instant, deviceZone) }));
  }
  return entries.sort((left, right) => order(left.instant) - order(right.instant)).map(({ entry }) => entry);
}

/** The other employers whose interviews the tracker warns about next to this one, as the card shows them. */
export function clashLines(
  source: Pick<ScheduleSource, "applications" | "interviews">,
  next: Pick<InterviewRound, "scheduledAt" | "timezone" | "durationMinutes" | "status">,
  current: { interviewId: string | null; applicationId: string | null },
): string[] {
  if (next.status !== "scheduled") return [];
  // An employer who said no takes nobody's time.
  const names = new Map(source.applications.filter((item) => item.status !== "rejected").map((item) => [item.id, item]));
  const slot = {
    ...next, ...current.interviewId ? { id: current.interviewId } : {},
    ...current.applicationId ? { applicationId: current.applicationId } : {},
  };
  return interviewClashes(slot, source.interviews.filter((item) => names.has(item.applicationId))).map(({ interview }) => {
    const { companyName, roleName } = names.get(interview.applicationId)!;
    const at = clock(resolveInstant(interview.scheduledAt!, interview.timezone), interview.timezone);
    return `${companyName} · ${roleName} · ${at} (${interview.timezone})`;
  });
}

function clock(instant: number, timezone: string): string {
  return wallTimeOf(new Date(instant).toISOString(), timezone).replace("T", " ");
}

/** An interview without a time comes last. */
function order(instant: number): number { return Number.isFinite(instant) ? instant : Number.MAX_SAFE_INTEGER; }
