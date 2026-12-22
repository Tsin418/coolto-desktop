// Agents copy times out of mail as wall clock ("10:00", "12 March"). JS reads an
// offset-less date-time in the computer's zone and a date-only value as UTC
// midnight, so neither may reach storage as given: resolve it in a named zone.
const ISO_TIME = new RegExp(
  "^(\\d{4})-(\\d{2})-(\\d{2})(?:[Tt ](\\d{2}):(\\d{2})(?::(\\d{2})(?:\\.(\\d{1,9}))?)?" +
  "([Zz]|[+-]\\d{2}:?\\d{2})?)?$", "u",
);
const DAY_MS = 86_400_000;
const formatters = new Map<string, Intl.DateTimeFormat>();

/** True when `Intl` (and so calendar sync) accepts the value as a time zone. */
export function isIanaTimeZone(value: string): boolean {
  if (!value || value.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: value }).format(0);
    return true;
  } catch {
    return false;
  }
}

/**
 * A named zone such as Asia/Shanghai. `Intl` also accepts bare offsets ("+08:00"),
 * which the macOS calendar bridge cannot resolve, so interviews refuse them.
 */
export function isNamedTimeZone(value: string): boolean {
  return isIanaTimeZone(value) && !/^(?:utc|gmt)?[+-]\d/iu.test(value);
}

/**
 * Parses ISO-8601 into epoch ms, or NaN. An explicit Z/±HH:MM keeps its instant;
 * an offset-less wall time (or a date-only value, read as 00:00 when allowed) is
 * resolved in `timeZone`, or in the computer's zone when `timeZone` is omitted.
 * A wall time that occurs twice resolves to the earlier one; one skipped by a DST
 * jump moves forward by the jump, as `Temporal`'s "compatible" option does.
 */
export function resolveInstant(
  value: string,
  timeZone?: string,
  options: { allowDateOnly?: boolean } = {},
): number {
  const match = ISO_TIME.exec(value.trim());
  if (!match) return Number.NaN;
  const [year, month, day, hour, minute, second] = [1, 2, 3, 4, 5, 6]
    .map((index) => Number(match[index] ?? 0)) as [number, number, number, number, number, number];
  const millisecond = Number((match[7] ?? "").padEnd(3, "0").slice(0, 3));
  if (match[4] === undefined && !options.allowDateOnly) return Number.NaN;
  if (month < 1 || month > 12 || hour > 23 || minute > 59 || second > 59) return Number.NaN;
  const wall = utcFields(year, month, day, hour, minute, second, millisecond);
  if (new Date(wall).getUTCDate() !== day) return Number.NaN;
  const offset = match[8];
  if (offset) return wall - offsetMinutes(offset) * 60_000;
  if (timeZone === undefined) {
    const local = new Date(2000, 0, 1, hour, minute, second, millisecond);
    local.setFullYear(year, month - 1, day);
    return local.getTime();
  }
  if (!isIanaTimeZone(timeZone)) return Number.NaN;
  return wallTimeInZone(wall, timeZone);
}

/** The clock an instant shows in `timeZone`, as a `datetime-local` field value (minutes). */
export function wallTimeOf(instant: string, timeZone: string): string {
  const time = Date.parse(instant);
  return new Date(time + zoneOffset(time, timeZone)).toISOString().slice(0, 16);
}

function wallTimeInZone(wall: number, timeZone: string): number {
  const before = zoneOffset(wall - DAY_MS, timeZone);
  const after = zoneOffset(wall + DAY_MS, timeZone);
  const matches = [wall - before, wall - after]
    .filter((time) => time + zoneOffset(time, timeZone) === wall);
  return matches.length ? Math.min(...matches) : wall - before;
}

/** Milliseconds the zone's wall clock is ahead of UTC at `time`. */
function zoneOffset(time: number, timeZone: string): number {
  const whole = time - (((time % 1000) + 1000) % 1000);
  const parts = formatter(timeZone).formatToParts(whole);
  const field = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value);
  const wall = utcFields(
    field("year"), field("month"), field("day"),
    field("hour") % 24, field("minute"), field("second"), 0,
  );
  return wall - whole;
}

function formatter(timeZone: string): Intl.DateTimeFormat {
  let value = formatters.get(timeZone);
  if (!value) {
    value = new Intl.DateTimeFormat("en-US", {
      timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric",
      hour: "numeric", minute: "numeric", second: "numeric",
    });
    formatters.set(timeZone, value);
  }
  return value;
}

function utcFields(
  year: number, month: number, day: number,
  hour: number, minute: number, second: number, millisecond: number,
): number {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(hour, minute, second, millisecond);
  return date.getTime();
}

function offsetMinutes(value: string): number {
  if (value === "Z" || value === "z") return 0;
  const digits = value.slice(1).replace(":", "");
  const hours = Number(digits.slice(0, 2));
  const minutes = Number(digits.slice(2));
  if (hours > 23 || minutes > 59) return Number.NaN;
  return (value.startsWith("-") ? -1 : 1) * (hours * 60 + minutes);
}
