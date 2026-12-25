/** A day or a month as a form asks for it. */
export interface PageDate { year: number; month: number; day?: number }

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const CHINESE_MONTHS = ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "十一", "十二"];

/** Reads a text that is nothing but a date. Null when it could also mean another day. */
export function parsePageDate(value: string): PageDate | null {
  const text = value.normalize("NFKC").trim();
  const ymd = /^(\d{4})\s*[-/.年]\s*(\d{1,2})(?:\s*月)?(?:\s*[-/.]?\s*(\d{1,2})\s*日?)?$/u.exec(text);
  if (ymd) return valid(Number(ymd[1]), Number(ymd[2]), ymd[3]);
  const my = /^(\d{1,2})\s*[-/.]\s*(\d{4})$/u.exec(text);
  if (my) return valid(Number(my[2]), Number(my[1]));
  const short = /^(\d{1,2})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(\d{4})$/u.exec(text);
  if (short) {
    const [first, second] = [Number(short[1]), Number(short[2])];
    if (first <= 12 && second <= 12 && first !== second) return null;
    return first > 12 ? valid(Number(short[3]), second, String(first)) : valid(Number(short[3]), first, String(second));
  }
  return parseNamedDate(text);
}

/** "15 February 2027", "February 15th, 2027" and "Feb 2027", also inside "Choose Monday, ...". */
export function parseNamedDate(text: string): PageDate | null {
  const name = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?";
  const monthFirst = new RegExp(`${name}\\s+(?:(\\d{1,2})(?:st|nd|rd|th)?,?\\s+)?(\\d{4})\\b`, "iu").exec(text);
  if (monthFirst) return valid(Number(monthFirst[3]), monthNumber(monthFirst[1]!), monthFirst[2]);
  const dayFirst = new RegExp(`(\\d{1,2})(?:st|nd|rd|th)?\\s+${name},?\\s+(\\d{4})\\b`, "iu").exec(text);
  return dayFirst ? valid(Number(dayFirst[3]), monthNumber(dayFirst[2]!), dayFirst[1]) : null;
}

/** 1 to 12 for "9月", "九月", "Sep" or "September"; 0 for anything else. */
export function monthOfCell(text: string): number {
  const clean = text.normalize("NFKC").trim();
  const digits = /^(\d{1,2})\s*月$/u.exec(clean);
  if (digits) return Number(digits[1]);
  const chinese = CHINESE_MONTHS.indexOf(clean.replace(/月$/u, ""));
  if (chinese >= 0 && clean.endsWith("月")) return chinese + 1;
  return /^[a-z]{3,9}\.?$/iu.test(clean) ? monthNumber(clean) : 0;
}

export function sameDate(left: PageDate | null, right: PageDate): boolean {
  return !!left && left.year === right.year && left.month === right.month && left.day === right.day;
}

/** Whether a field that shows `text` holds this date, in whatever order the page writes it. */
export function showsDate(text: string, date: PageDate): boolean {
  const named = parseNamedDate(text);
  const parsed = parsePageDate(text) ?? named;
  if (parsed) return parsed.year === date.year && parsed.month === date.month &&
    (parsed.day === undefined || date.day === undefined || parsed.day === date.day);
  // "15/02/27": a year of two digits stands last, behind day and month in either order.
  const brief = /(?<!\d)(\d{1,2})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(\d{2})(?!\d)/u.exec(text);
  if (brief && date.day !== undefined) {
    const [first, second, year] = [Number(brief[1]), Number(brief[2]), Number(brief[3])];
    return year === date.year % 100 && ((first === date.day && second === date.month) ||
      (first === date.month && second === date.day));
  }
  const numbers = (text.match(/\d+/gu) ?? []).map(Number);
  return numbers.includes(date.year) && numbers.includes(date.month) &&
    (date.day === undefined || numbers.includes(date.day));
}

export function isoDate(date: PageDate): string {
  const two = (value: number) => String(value).padStart(2, "0");
  return `${date.year}-${two(date.month)}${date.day === undefined ? "" : `-${two(date.day)}`}`;
}

/** A full date in the order a box asks for, such as "dd/mm/yyyy". */
export function dateInOrderOf(mask: string, { year, month, day }: PageDate): string {
  const two = (value: number) => String(value).padStart(2, "0");
  return mask.trim().toLowerCase().replace("yyyy", String(year)).replace("mm", two(month)).replace("dd", two(day ?? 1));
}

function monthNumber(name: string): number {
  return MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;
}

function valid(year: number, month: number, day?: string): PageDate | null {
  if (year < 1900 || year > 2100 || month < 1 || month > 12) return null;
  if (day === undefined) return { year, month };
  const value = Number(day);
  return value >= 1 && value <= new Date(year, month, 0).getDate() ? { year, month, day: value } : null;
}
