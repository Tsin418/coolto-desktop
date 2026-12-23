import { normalizeNumberText } from "./evidence-number-arabic.js";
import { extractEvidenceNumbers } from "./evidence-numbers.js";

/** One number a text states. `value` is what a message shows; the rest says what supports it. */
export interface NumericClaim {
  value: string;
  number: string;
  /** Set when the number belongs to a date: "2021-03" or "2021-03-15", never more than the text says. */
  date?: string;
  /** "2021.03" is one token, so only the same date or the same characters support it. */
  dotted?: boolean;
  /** The month is a name ("Mar"), so the same name elsewhere in the source supports it too. */
  named?: boolean;
  /** The day of a full date: without that date, only a source that writes it as a day supports it. */
  day?: boolean;
}
interface DateMention { raw: string; dates: string[]; dotted?: boolean; named?: boolean }

const YEAR = String.raw`((?:19|20)\d{2})`;
const MONTH = String.raw`(0?[1-9]|1[0-2])`;
const DAY = String.raw`(0?[1-9]|[12]\d|3[01])`;
const TO = String.raw`\s*(?:[-–—~至到/&]|to|and)\s*`;
const NAMES = ["jan(?:uary)?", "feb(?:ruary)?", "mar(?:ch)?", "apr(?:il)?", "may", "june?", "july?",
  "aug(?:ust)?", "sept?(?:ember)?", "oct(?:ober)?", "nov(?:ember)?", "dec(?:ember)?"];
const NAME = `(${NAMES.join("|")})`;
const WORD = String.raw`(?<![a-z])`;
/** Nothing that makes "2021.03" part of a longer number, a version or an amount. */
const ALONE = String.raw`(?<![\d.,a-z\p{Sc}]|\p{Sc}\s)`;
const NO_UNIT = String.raw`(?!\d|[%万亿倍元kmb]|\s*(?:%|倍|[万亿]?(?:元|美元|人民币)))`;

/** "2021.07-09" in a source also states the second month; "2021.07-12人" states a head count. */
const SHORT_RANGE = rule(`${ALONE}${YEAR}[./](0[1-9]|1[0-2])[-–—~至到](0[1-9]|1[0-2])(?![\\d./人个名次项家天年%])`);

type Reader = (part: string[]) => string[];
/** Tried in this order, so a day or a second month is not read as something else first. */
const SPELLINGS: Array<[RegExp, Reader, Pick<DateMention, "dotted" | "named">?]> = [
  [rule(`${WORD}${NAME}\\.?${TO}${NAME}\\.?,?\\s*${YEAR}(?!\\d)`), ([a, b, y]) => [ym(y, a), ym(y, b)], { named: true }],
  [rule(`${WORD}${NAME}\\.?\\s*${DAY}(?:st|nd|rd|th)?,?\\s+${YEAR}(?!\\d)`), ([m, d, y]) => [ymd(y, m, d)], { named: true }],
  [rule(`(?<!\\d)${DAY}(?:st|nd|rd|th)?\\s+${NAME}\\.?,?\\s*${YEAR}(?!\\d)`), ([d, m, y]) => [ymd(y, m, d)], { named: true }],
  [rule(`${WORD}${NAME}\\.?,?\\s*${YEAR}(?!\\d)`), ([m, y]) => [ym(y, m)], { named: true }],
  [rule(`(?<!\\d)${YEAR}\\s+${NAME}(?![a-z])`), ([y, m]) => [ym(y, m)], { named: true }],
  [rule(`(?<!\\d)${YEAR}\\s*年\\s*${MONTH}\\s*月\\s*${DAY}\\s*[日号]`), ([y, m, d]) => [ymd(y, m, d)]],
  [rule(`(?<!\\d)${YEAR}\\s*年\\s*${MONTH}\\s*月?${TO}${MONTH}\\s*月`), ([y, a, b]) => [ym(y, a), ym(y, b)]],
  [rule(`(?<!\\d)${YEAR}\\s*年\\s*${MONTH}\\s*月`), ([y, m]) => [ym(y, m)]],
  [rule(`${ALONE}${YEAR}([-./])${MONTH}\\2${DAY}(?!\\d)`), ([y, , m, d]) => [ymd(y, m, d)]],
  [rule(`${ALONE}${YEAR}\\.${MONTH}(?!\\.\\d{1,2}(?!\\d))${NO_UNIT}`), ([y, m]) => [ym(y, m)], { dotted: true }],
  [rule(`${ALONE}${YEAR}([-/])${MONTH}(?!\\2\\d{1,2}(?!\\d))${NO_UNIT}`), ([y, , m]) => [ym(y, m)]],
  [rule(`(?<![/-])${ALONE}${MONTH}\\.${YEAR}(?!\\.?\\d)`), ([m, y]) => [ym(y, m)], { dotted: true }],
  [rule(`(?<![/-])${ALONE}${MONTH}/${YEAR}(?!\\d)`), ([m, y]) => [ym(y, m)]],
];

/** Every number `text` states; the numbers of a date know which date they belong to. */
export function numericClaims(text: string): NumericClaim[] {
  const { mentions, rest } = readDates(text);
  const claims = mentions.flatMap(({ raw, dates, dotted, named }) => dotted
    ? [{ value: raw, number: raw, date: dates[0]!, dotted }]
    : dates.flatMap((date): NumericClaim[] => {
      const [year, month, day] = date.split("-").map((part) => String(Number(part)));
      return [
        { value: year!, number: year!, date },
        { value: named ? raw : month!, number: month!, date, ...(named ? { named } : {}) },
        ...(day ? [{ value: day, number: day, date, day: true }] : []),
      ];
    }));
  return [...claims, ...extractEvidenceNumbers(rest).map((value) => ({ value, number: value }))];
}

/**
 * Whether `source` holds a claim. A date counts in every spelling ("2021.03", "2021年3月",
 * "Mar 2021"), but only with the same precision: another month, a month the source does not
 * name and an end it does not have stay unsupported.
 */
export function evidenceSupports(source: string): (claim: NumericClaim) => boolean {
  const text = normalizeNumberText(source);
  const numbers = new Set(extractEvidenceNumbers(source));
  // What the source says outside its dates: a month or a day inside a date belongs to that date.
  const { mentions, rest } = readDates(source);
  const dates = new Set(mentions.flatMap((mention) => mention.dates));
  // A date also states its year and month. The year alone never vouches for the year of another month.
  const years = new Set([...dates].map((date) => date.slice(0, 4)));
  for (const date of [...dates]) dates.add(date.slice(0, 7));
  for (const [, year, from, to] of text.matchAll(SHORT_RANGE)) dates.add(ym(year, from)).add(ym(year, to));
  return (claim) => {
    if (claim.date ? dates.has(claim.date) : years.has(claim.number)) return true;
    if (claim.dotted) return hasWhole(text, claim.number);
    if (claim.named && namesMonth(rest, Number(claim.number))) return true;
    // Neither does "12 人" vouch for the 12th.
    if (claim.day) return statesDay(rest, claim.number) || endsRange(text, claim.date!, claim.number);
    // The month of a date needs a source that states a month: "5 人" does not vouch for May.
    if (claim.date && claim.number === String(Number(claim.date.slice(5, 7)))) {
      return dates.has(claim.date.slice(0, 7)) || statesMonth(rest, claim.number);
    }
    // The year of a full date is also held by another day of that month: "2021.05.10-12".
    if (claim.date?.startsWith(`${claim.number}-`) && dates.has(claim.date.slice(0, 7))) return true;
    return numbers.has(claim.number);
  };
}

/** The numbers of `text` that `source` does not hold, each once, as a message shows them. */
export function unsupportedNumericClaims(text: string, source: string): string[] {
  const supported = evidenceSupports(source);
  return [...new Set(numericClaims(text).filter((claim) => !supported(claim)).map(({ value }) => value))];
}

/** The dates of a text, and the text without them: their parts are no numbers of their own. */
export function readDates(value: string): { mentions: DateMention[]; rest: string } {
  const mentions: DateMention[] = [];
  let rest = normalizeNumberText(value);
  for (const [pattern, read, kind] of SPELLINGS) {
    rest = rest.replace(pattern, (raw: string, ...groups: unknown[]) => {
      const parts = groups.slice(0, groups.findIndex((group) => typeof group === "number")) as string[];
      mentions.push({ raw: raw.trim(), dates: read(parts), ...kind });
      return " ";
    });
  }
  return { mentions, rest };
}

function rule(source: string): RegExp { return new RegExp(source, "giu"); }
function ym(year = "", month = ""): string { return `${year}-${String(monthNumber(month)).padStart(2, "0")}`; }
function ymd(year = "", month = "", day = ""): string { return `${ym(year, month)}-${day.padStart(2, "0")}`; }

function monthNumber(value: string): number {
  return Number(value) || NAMES.findIndex((name) => new RegExp(`^${name}$`, "iu").test(value)) + 1;
}

/** "5 月" or "五月", also as the start of "3-5 月". */
function statesMonth(text: string, month: string): boolean {
  const han = ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "十一", "十二"][Number(month) - 1]!;
  return new RegExp(String.raw`(?<![\d.十])(?:0?${month}|${han})(?:\s*[-–—~至到、]\s*\d{1,2})?\s*月`, "u").test(text);
}

/** "12 日", "12号", "12th", "May 12" or "12 May"; also inside "1-3 日" and "May 12-14". */
function statesDay(text: string, day: string): boolean {
  const d = `0?${day}`;
  const name = `(?:${NAMES.map((item) => item[0]!.toUpperCase() + item.slice(1)).join("|")})`;
  const range = String.raw`\s*[-–—~至到、]\s*`;
  return [
    String.raw`(?<![\d.])${d}(?:${range}\d{1,2})?\s*[日号]`,
    String.raw`(?<![\d.])${d}(?:st|nd|rd|th)(?![a-z])`,
    String.raw`(?<![A-Za-z])${name}\.?\s*(?:\d{1,2}${range})?${d}(?!\d)`,
    String.raw`(?<![\d.])${d}\s+${name}(?![a-z])`,
  ].some((pattern) => new RegExp(pattern, "u").test(text));
}

/** "2021.05.10-12" also states the 12th of that month. */
function endsRange(text: string, date: string, day: string): boolean {
  const [year, month] = date.split("-");
  return new RegExp(String.raw`(?<!\d)${year}[-./]0?${Number(month)}[-./]\d{1,2}\s*[-–—~至到、]\s*0?${day}(?![\d./])`, "u")
    .test(text);
}

/** Capitalized only: "may" and "march" are words as well. */
function namesMonth(text: string, month: number): boolean {
  const name = NAMES[month - 1]!;
  return new RegExp(`(?<![A-Za-z])${name[0]!.toUpperCase()}${name.slice(1)}(?![a-z])`, "u").test(text);
}

function hasWhole(text: string, number: string): boolean {
  return new RegExp(String.raw`(?<![\d.])${number.replaceAll(".", String.raw`\.`)}(?!\d)`, "u").test(text);
}
