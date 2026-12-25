import { resolveInstant, wallTimeOf } from "../tracker/zoned-instant.js";
import { wallTimes, type MailTime } from "./mail-times.js";
import type { MailInterviewInput } from "./mail-update-types.js";
import { instantsIn } from "./mail-zone-words.js";

type ZoneFields = Pick<MailInterviewInput, "timezone" | "timezoneQuote">;

/** A zone with one meaning; "CST", or an offset that is no zone, is left open. */
export function zoneFields(time: MailTime, deviceZone: string): ZoneFields | null {
  if (!time.zone) return {};
  const { meaning, words } = time.zone;
  const here = time.minutes !== null && wallTimes(time).every((wall) =>
    instantsIn(wall, meaning).every((instant) => instant === resolveInstant(wall, deviceZone)));
  // "GMT+8" names no place, so the one of this computer is as good as another.
  if (here && (meaning.zones.length === 0 || /^(?:GMT|UTC|\+)/u.test(words))) return { timezone: deviceZone, timezoneQuote: words };
  if (meaning.zones.length !== 1 || meaning.offsets.length > 1) return null;
  // "14:00 CET" in summer is one of two times; the user says which.
  return wallTimes(time).every((wall) => instantsIn(wall, meaning).length === 1)
    ? { timezone: meaning.zones[0]!, timezoneQuote: words } : null;
}

/** Every moment the words can mean; without a zone they are on the clock of this computer. */
export const instantsOf = (time: MailTime, deviceZone: string): number[] => wallTimes(time).flatMap((wall) =>
  time.zone ? instantsIn(wall, time.zone.meaning) : [resolveInstant(wall, deviceZone)]);

/** "14:00 (GMT+1)": no place is named, but the time is exact, so it is told on the clock of this computer. */
export function onOwnClock(time: MailTime, deviceZone: string): ZoneFields & { startsAt: string } | null {
  if (!time.zone || time.zone.meaning.zones.length || time.zone.meaning.offsets.length !== 1) return null;
  const [wall, other] = wallTimes(time);
  if (!wall || other) return null;
  return { startsAt: ownWall(wall, time, deviceZone), timezone: deviceZone, timezoneQuote: time.zone.words };
}

/** A written time on the clock of this computer; the earlier one when it can be two. */
export function ownWall(wall: string, time: Pick<MailTime, "zone">, deviceZone: string): string {
  return time.zone ? wallTimeOf(new Date(Math.min(...instantsIn(wall, time.zone.meaning))).toISOString(), deviceZone) : wall;
}
