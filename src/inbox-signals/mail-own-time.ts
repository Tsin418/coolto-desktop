/** What a time written for another zone is on this computer, as the confirmation card says it. */
import type { InterviewInput } from "../tracker/child-types.js";
import { isIanaTimeZone, resolveInstant, wallTimeOf } from "../tracker/zoned-instant.js";
import { plainTimeText } from "./mail-times.js";
import type { MailUpdateView } from "./mail-update-types.js";
import { instantsIn, readZoneWords } from "./mail-zone-words.js";

export const OWN_TIME = "你的时间";
export const OWN_DUE_TIME = "截止（你的时间）";
type Time = Pick<InterviewInput, "scheduledAt" | "timezone">;

/**
 * `before → after|zone` with each side `YYYY-MM-DDTHH:mm` on this computer's clock; the renderer words
 * it. Nothing when both zones show the same clock.
 */
export function ownTime(next: Time, current: Time | null, deviceZone: string): string | null {
  const now = instantOf(next);
  const old = current ? instantOf(current) : Number.NaN;
  const differs = (time: Time | null, instant: number): boolean => Boolean(time) && Number.isFinite(instant) &&
    isIanaTimeZone(time!.timezone) && wall(instant, time!.timezone) !== wall(instant, deviceZone);
  if (!differs(next, now) && !differs(current, old)) return null;
  const sides = [...Number.isFinite(old) && old !== now ? [wall(old, deviceZone)] : [], wall(now, deviceZone)];
  return `${sides.join(" → ")}|${deviceZone}`;
}

/** The lines of an update: the interview, and the last moment when another zone is named for it. */
export function ownTimeFields(view: MailUpdateView, deviceZone: string): { label: string; value: string }[] {
  const fields: { label: string; value: string }[] = [];
  const next = view.interview?.next;
  if (next?.scheduledAt) {
    // "14:00 CET" in summer: both are shown, also where one of them is this computer's clock.
    const both = view.notes.includes("zone_unclear") ? readings(view.interview!.timeQuote, next, deviceZone) : null;
    const value = both ?? ownTime(next, view.interview!.current, deviceZone);
    if (value) fields.push({ label: OWN_TIME, value });
  }
  const due = view.deadline && /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) \((.+)\)$/u.exec(view.deadline.dueText);
  const value = due && ownTime({ scheduledAt: `${due[1]}T${due[2]}`, timezone: due[3]! }, null, deviceZone);
  if (value) fields.push({ label: OWN_DUE_TIME, value });
  return fields;
}

function readings(quote: string | null, next: Time, deviceZone: string): string | null {
  const zone = quote ? readZoneWords(plainTimeText(quote))[0] : undefined;
  if (!zone) return null;
  const saved = wall(instantOf(next), next.timezone);
  const all = instantsIn(saved, zone.meaning).sort((left, right) => left - right);
  return all.length > 1 ? `${all.map((instant) => wall(instant, deviceZone)).join(" / ")}|${deviceZone}` : null;
}

const instantOf = ({ scheduledAt, timezone }: Time): number =>
  scheduledAt && isIanaTimeZone(timezone) ? resolveInstant(scheduledAt, timezone) : Number.NaN;
const wall = (instant: number, zone: string): string => wallTimeOf(new Date(instant).toISOString(), zone);
