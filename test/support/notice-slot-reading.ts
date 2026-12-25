import { readNotice } from "../../src/inbox-signals/notice-reading.js";
import { readSlotOffer } from "../../src/inbox-signals/notice-slots.js";
import { resolveInstant, wallTimeOf } from "../../src/tracker/zoned-instant.js";

export const ZONE = "Asia/Shanghai";
/** A Friday, 13:30 in Shanghai. */
export const FRIDAY = Date.parse("2026-12-25T05:30:00Z");

/**
 * What a message comes to on this computer's clock, in one line: "settled 2026-12-29T14:00/45",
 * "pick …, …", "span …~…", "book <link> by …", or "none".
 */
export function reading(text: string, now = FRIDAY, pasted = false): string {
  const wall = (instant: number): string => wallTimeOf(new Date(instant).toISOString(), ZONE);
  const { update } = readNotice(text, { now, deviceZone: ZONE });
  if (update?.interview?.startsAt) {
    const { startsAt, timezone, durationMinutes } = update.interview;
    return `settled ${wall(resolveInstant(startsAt, timezone ?? ZONE))}${durationMinutes ? `/${durationMinutes}` : ""}`;
  }
  if (update) return update.change;
  const offer = readSlotOffer(text, { now, deviceZone: ZONE, pasted });
  if (!offer) return "none";
  const long = (minutes: number | undefined): string => minutes ? `/${minutes}` : "";
  return [
    ...offer.kind === "zone" ? ["which zone:"] : [],
    ...offer.times.length ? [`pick ${offer.times.map((item) => `${wall(item.instant)}${long(item.minutes)}`).join(", ")}`] : [],
    ...offer.windows.length ? [`span ${offer.windows.map((item) => `${wall(item.instant)}~${wall(item.until!)}${long(item.minutes)}`).join(", ")}`] : [],
    ...offer.link ? [`book ${offer.link}`] : [], ...offer.due ? [`by ${offer.due.dueAt}`] : [],
    ...offer.unreadable ? ["(more unread)"] : [],
  ].join(" ");
}
