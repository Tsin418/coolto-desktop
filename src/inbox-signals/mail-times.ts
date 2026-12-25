import { readClockWords, type MailClockWords } from "./mail-clock-words.js";
import { addDays, readDateWords, type MailDateWords } from "./mail-date-words.js";
import { inMailStamp } from "./mail-segments.js";
import { readZoneWords, type MailZoneWords } from "./mail-zone-words.js";

/** One time a mail names: its words, the days and clocks they can mean, and the zone next to them. */
export interface MailTime {
  index: number;
  end: number;
  /** Where the clock stands, for one that takes its day from words farther in front. */
  at: number;
  words: string;
  /** Empty when no date stands near the clock. */
  days: string[];
  /** Null for a day without a clock. */
  minutes: number[] | null;
  duration: number | null;
  zone: MailZoneWords | null;
  /** Something has to be done by then; nothing takes place at that time. */
  deadline: boolean;
  /** Labelled as the end of something. */
  ends: boolean;
  weekdayDiffers: boolean;
}

const NUMERAL = "〇零一二两三四五六七八九十";
const CHINESE_NUMBERS = new RegExp(
  `[${NUMERAL}]+(?=\\s*[年月日号])(?<!(?:周|星期|礼拜)[一二三四五六])|` +
  `(?<=(?:[上下中]午|午后|凌晨|傍晚|清晨|[早晚]上|早晨|[今明][早晚天]|[日号)]|(?:周|星期|礼拜)[一二三四五六日天])\\s?)[${NUMERAL}]+(?=\\s*[点时])|` +
  `(?<=(?:改|调整|变更|推迟|提前|延期|延后|挪|移|推)[到至为成]\\s?)[${NUMERAL}]+(?=\\s*点(?!\\s*[的点儿]))|` +
  `(?<=[点时]半?\\s?(?:[到至~—、-]|或者?|还是)\\s?)[${NUMERAL}]+(?=\\s*[点时])|` +
  `(?<=[点时])[${NUMERAL}]+(?=\\s*分)`, "gu",
);

/** The words for times that are written differently in Hong Kong and Taiwan. */
const TRADITIONAL: Record<string, string> = {
  點: "点", 時: "时", 週: "周", 號: "号", 後: "后", 間: "间", 鐘: "钟", 兩: "两", 禮: "礼", 結: "结", 傳: "传", 發: "发", 標: "标", 準: "准",
};

/** Full-width characters and Chinese numerals as plain digits: 十二月二十九日 → 12月29日. */
export function plainTimeText(value: string): string {
  return value.normalize("NFKC").replace(/[點時週號後間鐘兩禮結傳發標準]/gu, (character) => TRADITIONAL[character]!)
    .replace(CHINESE_NUMBERS, chineseNumber);
}

const ZONE_GAP = /^[\s,.;()（）·-]*$/u;
const DATE_AFTER = /^\s*(?:,|on|-|·|\()?\s*(?:on\s*)?$/iu;
const DUE_AFTER = /^[\s)）]*(?:之前|以前|前(?!台|端|往|来|去)|截止|为止|止\b)/u;
const DUE_BEFORE = new RegExp(
  "(?:截止|截至|最晚|最迟|不晚于|不迟于|有效期至|有效期到|\\b(?:deadline|due|by|before|no later than|not later than|until|till|expires?|closes?|valid until))" +
  "(?:日期|时间|于|至|到|\\s+(?:the|on|date|at|is|end of))*[\\s:]*$", "iu",
);

const ENDS_BEFORE = /(?:结束(?:时间)?|\bends?(?: time)?|\bto)\s*:\s*$/iu;

/**
 * Every time in one mail text; `text` as {@link plainTimeText} gives it, `sent` the day of that mail.
 * One zone named anywhere in the body ("all times are UK time") counts for every time in it.
 */
export function readMailTimes(text: string, sent: string, bodyStart = 0): MailTime[] {
  const named = <T extends { index: number }>(items: T[]): T[] =>
    items.filter((item) => !inMailStamp(text, bodyStart, item.index));
  const dates = named(readDateWords(text, sent));
  const clocks = named(readClockWords(text));
  const zones = readZoneWords(text);
  const inBody = zones.filter((item) => item.index >= bodyStart);
  // "15:00（纽约时间02:00）": a zone in front of a time is not that of the ones before it, in brackets of no other.
  const inBrackets = (zone: MailZoneWords): boolean => /[(（]\s*$/u.test(text.slice(0, zone.index));
  const leads = new Set(zones.filter((zone) => (/时间|時間/u.test(zone.words) || inBrackets(zone)) &&
    [...clocks, ...dates].some((item) => item.index >= zone.end && /^[^\S\n]*:?[^\S\n]*$/u.test(text.slice(zone.end, item.index)))));
  const trailing = zones.filter((item) => !leads.has(item));
  const only = new Set(inBody.map((item) => JSON.stringify(item.meaning))).size === 1
    ? inBody.find((item) => !(leads.has(item) && inBrackets(item))) ?? null : null;
  const used = new Set<MailDateWords>();
  const times = clocks.map((clock, index): MailTime => {
    const date = dateFor(text, dates, clock, clocks[index - 1]?.end ?? 0, zones);
    if (date) used.add(date);
    const start = Math.min(clock.index, date?.index ?? clock.index);
    const zone = zoneFor(text, { trailing, zones }, clock, clocks[index + 1]?.index ?? text.length, start)
      ?? (clock.index >= bodyStart && !(only && clock.index < only.index && leads.has(only)) ? only : null);
    const beside = zone && zone.index < Math.min(clock.end + 16, clocks[index + 1]?.index ?? text.length);
    const end = Math.max(clock.end, date?.end ?? 0, beside ? zone.end : 0);
    return {
      index: start, end, at: clock.index, words: text.slice(start, end).replace(/\s+/gu, " ").trim().slice(0, 80),
      days: date?.days ?? [], minutes: clock.minutes, duration: clock.duration, zone,
      deadline: isDue(text, start, end), ends: ENDS_BEFORE.test(text.slice(Math.max(0, start - 16), start)),
      weekdayDiffers: date?.weekdayDiffers === true,
    };
  });
  for (const date of dates) {
    if (used.has(date)) continue;
    times.push({
      index: date.index, end: date.end, at: date.index, words: text.slice(date.index, date.end), days: date.days,
      minutes: null, duration: null, zone: null, deadline: isDue(text, date.index, date.end), ends: false,
      weekdayDiffers: date.weekdayDiffers === true,
    });
  }
  return times.sort((left, right) => left.index - right.index);
}

/** `YYYY-MM-DDTHH:mm` of every day and clock the words can mean; 24:00 is the end of its day. */
export function wallTimes(time: MailTime): string[] {
  return time.days.flatMap((day) => (time.minutes ?? []).map((value) =>
    `${addDays(day, Math.floor(value / 1440))}T${String(Math.floor(value / 60) % 24).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`));
}

function dateFor(
  text: string, dates: readonly MailDateWords[], clock: MailClockWords, previousEnd: number, zones: readonly MailZoneWords[],
): MailDateWords | undefined {
  const before = dates.filter((item) => item.end <= clock.index || item.index <= clock.index).at(-1);
  const after = dates.find((item) => item.index >= clock.end);
  // "10:30 on 5 January": the date follows, unless this clock already belongs to one before it.
  // "1pm ET on January 5" too.
  const zone = after && zones.find((item) => item.index >= clock.end && item.end <= after.index);
  const gap = zone && ZONE_GAP.test(text.slice(clock.end, zone.index)) ? zone.end : clock.end;
  const follows = after && after.index - gap <= 12 && DATE_AFTER.test(text.slice(gap, after.index).replace(/^\s*\)/u, ""));
  // "Dec 28 at 10:00 AM, Dec 29 at 2:00 PM": the date written right before the clock is its own.
  const tight = before && before.end > previousEnd && /^\s*(?:at|@)\s*$/iu.test(text.slice(before.end, clock.index));
  if (tight) return before;
  const farther = follows && before && clock.index - before.end > after.index - clock.end;
  if (before && (!follows || before.end > previousEnd) && !farther && clock.index - before.end <= 80 &&
      (text.slice(before.end, clock.index).match(/\n/gu)?.length ?? 0) <= 4) return before;
  return follows ? after : undefined;
}

function zoneFor(
  text: string, { trailing, zones }: Record<"trailing" | "zones", readonly MailZoneWords[]>, clock: MailClockWords, nextClock: number, start: number,
): MailZoneWords | undefined {
  const after = trailing.find((item) => item.index >= clock.end - 1);
  if (after && after.index <= nextClock && after.index - clock.end <= 14 &&
      ZONE_GAP.test(text.slice(clock.end, after.index))) return after;
  // "纽约时间1月5日9:00": the zone may stand before the date too.
  return [clock.index, start].map((from) => zones.filter((item) => item.end <= from && from - item.end <= 6 &&
    /^[\s,:()（）]*$/u.test(text.slice(item.end, from))).at(-1)).find(Boolean);
}

function isDue(text: string, start: number, end: number): boolean {
  return DUE_AFTER.test(text.slice(end, end + 8)) || DUE_BEFORE.test(text.slice(Math.max(0, start - 40), start));
}

function chineseNumber(value: string): string {
  const digits = [...value].map((item) => item === "两" ? 2 : item === "十" ? 10 : Math.max(0, "零一二三四五六七八九".indexOf(item)));
  if (!value.includes("十")) return digits.join("");
  const ten = value.indexOf("十");
  return String((ten === 0 ? 1 : digits[ten - 1]!) * 10 + (digits[ten + 1] ?? 0));
}
