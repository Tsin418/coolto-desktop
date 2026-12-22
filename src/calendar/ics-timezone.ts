import { wallTimeOf } from "../tracker/zoned-instant.js";

const MINUTE = 60_000;
const DAY = 86_400_000;
const WEEKDAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"] as const;

interface Change { wall: Date; before: number; after: number }

/** Minutes the zone's clock is ahead of UTC at `time`. */
export function zoneOffsetMinutes(time: number, timezone: string): number {
  const minute = Math.floor(time / MINUTE) * MINUTE;
  const wall = Date.parse(`${wallTimeOf(new Date(minute).toISOString(), timezone)}:00.000Z`);
  return (wall - minute) / MINUTE;
}

/**
 * The VTIMEZONE lines for a zone, or null when its clock changes follow no yearly rule
 * (Morocco moves with Ramadan): such an event is written in UTC instead. The rules are
 * read from the computer's own time zone data and checked for the years around the event.
 */
export function zoneDefinition(timezone: string, around: Date): string[] | null {
  const year = around.getUTCFullYear();
  const years = [year - 1, year, year + 1].map((value) => changesIn(value, timezone));
  const count = years[0]!.length;
  if (years.some((changes) => changes.length !== count) || (count !== 0 && count !== 2)) return null;
  if (!count) {
    const offset = zoneOffsetMinutes(around.getTime(), timezone);
    return wrap(timezone, [observance("STANDARD", "19700101T000000", offset, offset)]);
  }
  const parts: string[][] = [];
  for (const index of [0, 1]) {
    const occurrences = years.map((changes) => changes[index]!);
    const rule = yearlyRule(occurrences);
    if (!rule) return null;
    const { wall, before, after } = occurrences[0]!;
    // Starts the year before the event, so the first days of January have an offset too.
    parts.push(observance(after > before ? "DAYLIGHT" : "STANDARD", localStamp(wall), before, after, rule));
  }
  return wrap(timezone, parts);
}

function wrap(timezone: string, parts: string[][]): string[] {
  return ["BEGIN:VTIMEZONE", `TZID:${timezone}`, ...parts.flat(), "END:VTIMEZONE"];
}

function observance(
  kind: "STANDARD" | "DAYLIGHT", start: string, before: number, after: number, rule?: string,
): string[] {
  return [
    `BEGIN:${kind}`, `DTSTART:${start}`,
    `TZOFFSETFROM:${offsetText(before)}`, `TZOFFSETTO:${offsetText(after)}`,
    ...(rule ? [`RRULE:FREQ=YEARLY;${rule}`] : []), `END:${kind}`,
  ];
}

/** The clock changes of one calendar year, each with the wall time shown just before it. */
function changesIn(year: number, timezone: string): Change[] {
  const changes: Change[] = [];
  const end = Date.UTC(year + 1, 0, 1);
  for (let day = Date.UTC(year, 0, 1); day < end; day += DAY) {
    const before = zoneOffsetMinutes(day, timezone);
    const after = zoneOffsetMinutes(day + DAY, timezone);
    if (before === after) continue;
    let low = day;
    let high = day + DAY;
    while (high - low > MINUTE) {
      const middle = low + Math.floor((high - low) / 2 / MINUTE) * MINUTE;
      if (zoneOffsetMinutes(middle, timezone) === before) low = middle; else high = middle;
    }
    changes.push({ wall: new Date(high + before * MINUTE), before, after });
  }
  return changes;
}

/** "BYMONTH=3;BYDAY=2SU" when the same rule gives every one of the changes. */
function yearlyRule(changes: Change[]): string | null {
  const first = changes[0]!;
  const same = changes.every(({ wall, before, after }) =>
    before === first.before && after === first.after &&
    wall.getUTCMonth() === first.wall.getUTCMonth() && wall.getUTCDay() === first.wall.getUTCDay() &&
    clock(wall) === clock(first.wall));
  if (!same) return null;
  const from = (rule: string) => `BYMONTH=${first.wall.getUTCMonth() + 1};BYDAY=${rule}` +
    WEEKDAYS[first.wall.getUTCDay()];
  if (changes.every(({ wall }) => wall.getUTCDate() + 7 > daysInMonth(wall))) return from("-1");
  const week = Math.ceil(first.wall.getUTCDate() / 7);
  return changes.every(({ wall }) => Math.ceil(wall.getUTCDate() / 7) === week)
    ? from(String(week)) : null;
}

function daysInMonth(value: Date): number {
  return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth() + 1, 0)).getUTCDate();
}

function clock(value: Date): number {
  return value.getUTCHours() * 60 + value.getUTCMinutes();
}

function offsetText(minutes: number): string {
  const total = Math.abs(minutes);
  return `${minutes < 0 ? "-" : "+"}${two(Math.floor(total / 60))}${two(total % 60)}`;
}

/** A Date whose UTC fields hold a wall time, as YYYYMMDDTHHMMSS. */
export function localStamp(wall: Date): string {
  return wall.toISOString().slice(0, 19).replace(/[-:]/gu, "");
}

function two(value: number): string {
  return String(value).padStart(2, "0");
}
