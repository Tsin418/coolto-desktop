/** Dates as people write them in a mail, in Chinese and English, read from the day the mail was sent. */
export interface MailDateWords {
  index: number;
  end: number;
  /** The days it can mean, `YYYY-MM-DD`; more than one when the words leave it open. */
  days: string[];
  /** A weekday written next to the date names another day. */
  weekdayDiffers?: true;
}

const DAY_MS = 86_400_000;
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august",
  "september", "october", "november", "december"];
/** "may" and "mar" are also ordinary words, so months in small letters count only when written out. */
const MONTH = MONTHS.map((name) => {
  const title = name[0]!.toUpperCase() + name.slice(1);
  const short = name === "september" ? ["Sept", "Sep"] : [title.slice(0, 3)];
  return [...name === "may" || name === "march" ? [] : [name], title, title.toUpperCase(),
    ...short, ...short.map((item) => item.toUpperCase())].join("|");
}).join("|");
const WEEKDAY_NAMES = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const RELATIVE: Record<string, number> = {
  今天: 0, 今日: 0, 今晚: 0, 今早: 0, 明天: 1, 明日: 1, 明早: 1, 明晚: 1, 后天: 2, 大后天: 3,
  today: 0, tonight: 0, tomorrow: 1, "day after tomorrow": 2,
};

const PATTERNS: readonly [RegExp, (match: RegExpExecArray, sent: string) => string[]][] = [
  [/(?<!\d|\d[/.-])(\d{4})\s*[年/.-]\s*(\d{1,2})\s*[月/.-]\s*(\d{1,2})(?:\s*[日号])?(?!\d)/gu,
    (match) => day(match[1], match[2], match[3])],
  [/(?<!\d)(\d{1,2})\s*月\s*(\d{1,2})(?:\s*[日号])?(?!\d)/gu, (match, sent) => yearless(match[1], match[2], sent)],
  [/(?<!\d|\d[/.-])(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?!\d)/gu,
    (match) => [...day(match[3], match[1], match[2]), ...day(match[3], match[2], match[1])]],
  [new RegExp(`\\b(${MONTH})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?!\\d|:\\d|\\.\\d|\\s*[ap]\\.?m)(?:,?\\s+(\\d{4})(?!\\d))?`, "gu"),
    (match, sent) => named(match[1]!, match[2], match[3], sent)],
  [new RegExp(`(?<![\\d:])(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MONTH})\\b\\.?(?:,?\\s+(\\d{4})(?!\\d))?`, "gu"),
    (match, sent) => named(match[2]!, match[1], match[3], sent)],
  [/(?<!\d|\d[/.:-])(\d{1,2})\/(\d{1,2})(?![\d/])/gu,
    (match, sent) => [...yearless(match[1], match[2], sent), ...yearless(match[2], match[1], sent)]],
  // "12-29 16:30" in a text message; "09-18" alone is a range.
  [/(?<![\d:/.-])(\d{2})-(\d{2})(?=\s+\d{1,2}:\d{2})/gu, (match, sent) => yearless(match[1], match[2], sent)],
  // 12.29 is a date only before a weekday or a clock time; elsewhere it is a number.
  [/(?<!\d|\d[/.:-])(\d{1,2})\.(\d{1,2})(?=\s*(?:\(?(?:周|星期|礼拜)|凌晨|早|上午|中午|下午|傍晚|晚|\d{1,2}(?::|\s*点)))/gu,
    (match, sent) => yearless(match[1], match[2], sent)],
  [/大后天|后天|今[天日晚早]|明[天日晚早]|\b(?:day\s+after\s+tomorrow|today|tonight|tomorrow)\b/giu,
    (match, sent) => [addDays(sent, RELATIVE[match[0].toLowerCase().replace(/\s+/gu, " ")]!)]],
  // "3日内" is a length of time; "5号楼" and "中关村大街27号" are places.
  [/(?<![\d月路街巷弄]|大道|\d[/.:-])(\d{1,2})\s*(?:日(?!(?:之|以)?内(?!部))|号(?!楼|大楼|办公楼|线(?![上下])|门(?!店)|厅|馆|口|院|栋|室|会议室|面试室))(?!\d(?!\d?\s*[:点时]))/gu,
    (match, sent) => dayOfMonth(Number(match[1]), sent)],
];
/** "下周周四", "next week on Thursday" and "Thursday next week" name that week, not the coming Thursday. */
const WEEKDAYS =
  /(下下|下|上|本|这)?个?(?:(?:周|星期|礼拜)的?\s*)??(?:周|星期|礼拜)([一二三四五六日天])|\b(?:(next|this|coming|last)\s+(week,?\s+(?:on\s+)?)?)?(sun|mon|tue|wed|thu|fri|sat)(?:day|sday|nesday|rsday|urday|s|r|rs)?\b(?:\s+(?:of\s+)?(next|this|last)\s+week\b)?/giu;
/** "元旦后第一个周二", "the first Tuesday of March": counted from a day that is not worked out here. */
const COUNTED = /(?:第\s*[一二三四五1-5]\s*个?|后的|\b(?:first|second|third|fourth)\s)\s*$/iu;
const OF_WEEK: Record<string, string> = { next: "下", coming: "下", this: "本", last: "上" };

/** `sent` is the day the mail was sent, `YYYY-MM-DD`: "tomorrow" and a missing year count from it. */
export function readDateWords(text: string, sent: string): MailDateWords[] {
  const found: MailDateWords[] = [];
  for (const [pattern, read] of PATTERNS) {
    for (const match of text.matchAll(pattern)) {
      const index = match.index;
      const end = index + match[0].length;
      if (found.some((item) => index < item.end && end > item.index)) continue;
      const days = [...new Set(read(match as RegExpExecArray, sent))];
      if (days.length > 0) found.push({ index, end, days });
    }
  }
  for (const match of text.matchAll(WEEKDAYS)) {
    const index = match.index;
    const end = index + match[0].length;
    const weekday = match[2] ? "日一二三四五六天".indexOf(match[2]) % 7
      : WEEKDAY_NAMES.indexOf(match[5]!.toLowerCase());
    const week = match[6] ?? (match[4] ? match[3] : undefined);
    const which = match[1] ?? (week ? OF_WEEK[week.toLowerCase()] : match[3]) ?? "";
    const beside = found.find((item) => isGap(text.slice(end, item.index)) && item.index >= end ||
      isGap(text.slice(item.end, index)) && index >= item.end);
    if (!beside) {
      found.push({ index, end, days: COUNTED.test(text.slice(0, index)) ? [] : weekdayDays(weekday, which.toLowerCase(), sent) });
      continue;
    }
    const agreeing = beside.days.filter((item) => weekdayOf(item) === weekday);
    if (agreeing.length > 0) beside.days = agreeing; // it also tells 4 January from 1 April
    else beside.weekdayDiffers = true;
    beside.index = Math.min(beside.index, index);
    beside.end = Math.max(beside.end, end);
  }
  return found.sort((left, right) => left.index - right.index);
}

export function addDays(value: string, days: number): string {
  return new Date(Date.parse(`${value}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Only spacing and punctuation between a weekday and its date. */
function isGap(value: string): boolean {
  return value.length <= 4 && /^[\s,.()|·-]*$/u.test(value);
}

function day(year: string | undefined, month: string | undefined, date: string | undefined): string[] {
  const value = `${year}-${String(month).padStart(2, "0")}-${String(date).padStart(2, "0")}`;
  const time = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? [value] : [];
}

/** Without a year it is the next such day, or one of the last two months: mails look ahead, and quote. */
function yearless(month: string | undefined, date: string | undefined, sent: string): string[] {
  const earliest = addDays(sent, -60);
  const year = Number(sent.slice(0, 4));
  return [year - 1, year, year + 1, year + 2, year + 3, year + 4]
    .flatMap((value) => day(String(value), month, date)).filter((value) => value >= earliest).slice(0, 1);
}

function named(month: string, date: string | undefined, year: string | undefined, sent: string): string[] {
  const number = String(MONTHS.findIndex((name) => name.startsWith(month.toLowerCase().slice(0, 3))) + 1);
  return year ? day(year, number, date) : yearless(number, date, sent);
}

function dayOfMonth(date: number, sent: string): string[] {
  const days = Array.from({ length: 62 }, (_, index) => addDays(sent, index));
  return days.filter((value) => Number(value.slice(8)) === date).slice(0, 1);
}

function weekdayDays(weekday: number, which: string, sent: string): string[] {
  const upcoming = addDays(sent, (weekday - weekdayOf(sent) + 7) % 7);
  const monday = addDays(sent, -((weekdayOf(sent) + 6) % 7));
  const inWeek = (weeks: number): string => addDays(monday, weeks * 7 + (weekday + 6) % 7);
  const later = upcoming === sent ? [upcoming, addDays(sent, 7)] : [upcoming];
  switch (which) {
    case "下下": return [inWeek(2)];
    case "下": return [inWeek(1)];
    case "上": case "last": return [inWeek(-1)];
    case "本": case "这": return [inWeek(0)];
    // Some people mean the coming one, others the one in the week after.
    case "next": return [...new Set([upcoming === sent ? addDays(sent, 7) : upcoming, inWeek(1)])];
    default: return later;
  }
}

function weekdayOf(value: string): number {
  return new Date(`${value}T00:00:00Z`).getUTCDay();
}
