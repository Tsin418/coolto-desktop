/** The ways a date or a time is written in a table of job applications. */

export interface SheetMoment {
  year: number;
  month: number;
  day: number;
  time?: { hour: number; minute: number };
  /** The text named no year; it was inferred. */
  guessedYear?: true;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?";

interface Found { year?: number; month: number; day: number; rest: string }

/** `after`: an interview follows its application; without it, a date lies in the past. */
export function parseSheetMoment(
  text: string, now: Date, when: "past" | "interview" = "past", after?: SheetMoment,
): SheetMoment | undefined {
  const value = text.normalize("NFKC").trim().toLowerCase();
  if (!value || value.length > 80) return undefined;
  const found = dateIn(value, now);
  if (!found) return undefined;
  const { month, day, rest } = found;
  const year = found.year ?? (when === "past" ? pastYear(month, day, now) : interviewYear(month, day, now, after));
  const date = new Date(year, month - 1, day);
  if (year < 1990 || year > 2100 || date.getMonth() !== month - 1 || date.getDate() !== day) return undefined;
  const time = timeIn(rest);
  return { year, month, day, ...(time ? { time } : {}), ...(found.year ? {} : { guessedYear: true as const }) };
}

function dateIn(value: string, now: Date): Found | undefined {
  const made = (match: RegExpExecArray, year: string | number | undefined, month: string | number, day: string | number): Found => ({
    ...(year === undefined ? {} : { year: Number(year) < 100 ? 2000 + Number(year) : Number(year) }),
    month: Number(month), day: Number(day), rest: value.slice(match.index + match[0].length),
  });
  let match: RegExpExecArray | null;
  if ((match = /^(今天|昨天|前天)/u.exec(value))) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ["今天", "昨天", "前天"].indexOf(match[1]!));
    return made(match, date.getFullYear(), date.getMonth() + 1, date.getDate());
  }
  if ((match = /(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})\s*[日号]?/u.exec(value))) return made(match, match[1], match[2]!, match[3]!);
  if ((match = /^(20\d{2})(\d{2})(\d{2})(?!\d)/u.exec(value))) return made(match, match[1], match[2]!, match[3]!);
  // "26/3/5": a first number above 12 cannot be a month, so it is the year.
  if ((match = /^(\d{2})[/.-](\d{1,2})[/.-](\d{1,2})(?!\d)/u.exec(value)) && Number(match[1]) > 12) {
    return made(match, match[1], match[2]!, match[3]!);
  }
  if ((match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})(?!\d)/u.exec(value))) {
    // Excel in English writes month/day/year.
    const [, first, second, year] = match;
    return Number(first) > 12 ? made(match, year, second!, first!) : made(match, year, first!, second!);
  }
  if ((match = /(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]?/u.exec(value))) return made(match, undefined, match[1]!, match[2]!);
  if ((match = /^(\d{1,2})[/.-](\d{1,2})(?![\d/.a-z-])/u.exec(value))) return made(match, undefined, match[1]!, match[2]!);
  if ((match = new RegExp(`${MONTH}\\s*(\\d{1,2})(?:st|nd|rd|th)?(?!\\d)(?:,?\\s*(\\d{4}))?`, "u").exec(value))) {
    return made(match, match[3], MONTHS.indexOf(match[1]!) + 1, match[2]!);
  }
  if ((match = new RegExp(`(?<!\\d)(\\d{1,2})[\\s-]*${MONTH}(?:[\\s,-]*(\\d{4}|\\d{2}(?!\\d|:)))?`, "u").exec(value))) {
    return made(match, match[3], MONTHS.indexOf(match[2]!) + 1, match[1]!);
  }
  // A serial number of Excel, as a cell without a date format shows it.
  if ((match = /^([456]\d{4})(\.\d+)?$/u.exec(value))) {
    const moment = new Date(Date.UTC(1899, 11, 30) + Math.round(Number(value) * 1440) * 60_000);
    const clock = match[2] ? ` ${moment.toISOString().slice(11, 16)}` : "";
    return { year: moment.getUTCFullYear(), month: moment.getUTCMonth() + 1, day: moment.getUTCDate(), rest: clock };
  }
  return undefined;
}

function timeIn(rest: string): SheetMoment["time"] {
  const match = /(上午|早上|中午|下午|晚上)?\s*(?<![\d.])(\d{1,2})\s*(?:([:点时])\s*(\d{1,2}|半)?\s*分?|(?=\s*[ap]\.?m))\s*([ap])?\.?(?:m\.?)?/u.exec(rest);
  if (!match) return undefined;
  const [, part, hours, , minutes, half] = match;
  let hour = Number(hours);
  const minute = minutes === "半" ? 30 : Number(minutes ?? 0);
  if ((part === "下午" || part === "晚上" || half === "p") && hour < 12) hour += 12;
  if (half === "a" && hour === 12) hour = 0;
  if (part === "中午" && hour < 3) hour += 12;
  return hour < 24 && minute < 60 ? { hour, minute } : undefined;
}

/** The most recent time this month and day has passed. */
function pastYear(month: number, day: number, now: Date): number {
  const year = now.getFullYear();
  return new Date(year, month - 1, day).getTime() > now.getTime() ? year - 1 : year;
}

/** The first such day from the application on; without one, the day nearest to today. */
function interviewYear(month: number, day: number, now: Date, after?: SheetMoment): number {
  if (after) {
    const from = new Date(after.year, after.month - 1, after.day).getTime();
    return new Date(after.year, month - 1, day).getTime() < from ? after.year + 1 : after.year;
  }
  const distance = (year: number) => Math.abs(new Date(year, month - 1, day).getTime() - now.getTime());
  const year = now.getFullYear();
  return [year - 1, year, year + 1].sort((left, right) => distance(left) - distance(right))[0]!;
}

export function momentDate({ year, month, day, time }: SheetMoment): Date {
  // A day without a time is kept at noon, so that no time zone moves it to another day.
  return new Date(year, month - 1, day, time?.hour ?? 12, time?.minute ?? 0);
}

export function dayText(date: Date): string {
  const two = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

export function minuteText(date: Date): string {
  return `${dayText(date)} ${date.toTimeString().slice(0, 5)}`;
}
