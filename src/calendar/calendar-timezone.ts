const OFFSET = /^(?:utc|gmt)?([+-])(\d{1,2})(?::?(\d{2}))?$/iu;

/** Zones that keep one offset all year, for offsets that are not whole hours. */
const PART_HOUR_ZONES: Record<string, string> = {
  "-570": "Pacific/Marquesas", "210": "Asia/Tehran", "270": "Asia/Kabul",
  "330": "Asia/Kolkata", "345": "Asia/Kathmandu", "390": "Asia/Yangon",
  "525": "Australia/Eucla", "570": "Australia/Darwin",
};

/**
 * The tz-database ID EventKit needs, or null when there is none. EventKit only
 * resolves IDs, while an older interview may hold an offset ("+08:00", "UTC+8")
 * or, since `Intl` ignores case, a lower-case name.
 */
export function calendarTimezone(value: string): string | null {
  const name = value.trim();
  const offset = OFFSET.exec(name);
  if (offset) return offsetZone(offset);
  try {
    const canonical = new Intl.DateTimeFormat("en", { timeZone: name }).resolvedOptions().timeZone;
    // `Intl` also renames aliases (Asia/Kolkata -> Asia/Calcutta): keep the user's own.
    const recased = canonical.toLowerCase() === name.toLowerCase() || /^[a-z]/u.test(name);
    return recased ? canonical : name;
  } catch {
    return null;
  }
}

function offsetZone([, sign, hourText, minuteText]: RegExpExecArray): string | null {
  const hours = Number(hourText);
  const minutes = Number(minuteText ?? 0);
  const total = (sign === "-" ? -1 : 1) * (hours * 60 + minutes);
  if (minutes) return PART_HOUR_ZONES[String(total)] ?? null;
  if (total === 0) return "Etc/UTC";
  // Etc names count the other way round: Etc/GMT-8 is eight hours ahead of UTC.
  if (total > 14 * 60 || total < -12 * 60) return null;
  return `Etc/GMT${total > 0 ? "-" : "+"}${hours}`;
}
