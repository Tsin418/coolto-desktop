/** Times to propose for an interview: working days, around the interviews that are written down. */
import type { InterviewRound } from "../tracker/child-types.js";
import { interviewClashes, type InterviewClash } from "../tracker/interview-clash.js";
import { resolveInstant, wallTimeOf } from "../tracker/zoned-instant.js";
import type { ReplyTime } from "./reply-types.js";

const DAY = 86_400_000;
const STARTS = ["10:00", "14:00", "16:00"];
/** Fixed days off that need no yearly calendar. */
const HOLIDAYS = new Set(["01-01"]);
const HOLIDAYS_CN = new Set(["05-01", "10-01", "10-02", "10-03", "10-04", "10-05", "10-06", "10-07"]);
const WANTED = 3;
/** A time proposed by the app is over by this minute of the employer's day. */
const DAY_END = 19 * 60;

export interface SlotRequest {
  now: number;
  /** The zone the times are proposed in: the employer's. */
  zone: string;
  /** The zone of this computer: nobody is offered a time in their own night. */
  deviceZone: string;
  minutes: number;
  /** Every interview that is written down, the one to be moved included. */
  interviews: readonly InterviewRound[];
  /** Times that were offered and do not fit: they are not proposed back. */
  refused?: readonly ReplyTime[] | undefined;
}

export function freeSlots({ now, zone, deviceZone, minutes, interviews, refused = [] }: SlotRequest): ReplyTime[] {
  const busy = interviews.filter((item) => item.status === "scheduled");
  const found: ReplyTime[] = [];
  for (let ahead = 1; ahead <= 21 && found.length < WANTED; ahead += 1) {
    const day = wallTimeOf(new Date(now + ahead * DAY).toISOString(), zone).slice(0, 10);
    const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
    if (weekday === 0 || weekday === 6 || HOLIDAYS.has(day.slice(5)) ||
        zone === "Asia/Shanghai" && HOLIDAYS_CN.has(day.slice(5))) continue;
    // Each day tries another hour first, so the three differ.
    const order = STARTS.map((_, index) => STARTS[(index + found.length) % STARTS.length]!);
    for (const clock of order) {
      if (Number(clock.slice(0, 2)) * 60 + minutes > DAY_END) continue;
      const start = resolveInstant(`${day}T${clock}`, zone);
      const own = Number(wallTimeOf(new Date(start).toISOString(), deviceZone).slice(11, 13));
      if (own < 8 || own > 21) continue;
      const end = start + minutes * 60_000;
      if (refused.some((item) => start < item.end && item.start < end)) continue;
      const slot = { scheduledAt: new Date(start).toISOString(), timezone: zone, durationMinutes: minutes };
      // No application is excepted: the user cannot be in two rooms of one employer either.
      if (interviewClashes(slot, busy).length) continue;
      found.push({ start, end });
      break;
    }
  }
  return found;
}

/** What a time the user typed runs into; the interview it replaces is not in its way. */
export function slotClash(
  { start, end }: ReplyTime, zone: string, interviews: readonly InterviewRound[], movedId?: string,
): InterviewClash | undefined {
  const slot = {
    scheduledAt: new Date(start).toISOString(), timezone: zone, durationMinutes: (end - start) / 60_000,
    ...movedId ? { id: movedId } : {},
  };
  const found = interviewClashes(slot, interviews);
  return found.find((item) => item.overlaps) ?? found[0];
}
