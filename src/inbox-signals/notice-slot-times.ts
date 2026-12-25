/** The times a message leaves to choose from: single ones, and spans to take an hour of. */
import { readClockWords } from "./mail-clock-words.js";
import { addDays } from "./mail-date-words.js";
import { wallTimes, type MailTime } from "./mail-times.js";
import { instantsOf } from "./notice-zone-fields.js";

export interface OfferedTime {
  /** Epoch milliseconds. */
  instant: number;
  /** The end of a span to take a time of. */
  until?: number;
  /** As far as the message tells how long it takes. */
  minutes?: number;
  /** As the employer wrote it, when the message names a zone: "14:00 CET". */
  theirs?: string;
  /** When that can be two times: the offset this one takes, "UTC+2". */
  offset?: string;
}

export interface OfferedTimes {
  times: OfferedTime[];
  windows: OfferedTime[];
  /** Those that are full or taken back, epoch milliseconds. */
  off: number[];
  /** One written time can be two: "14:00 CET" in summer. */
  zoneOpen: boolean;
  /** Something that looks like a time could not be told for sure. */
  unreadable: boolean;
}

/** Not a talk: "9:00 签到", "入职体检 12月30日". */
const BESIDE = /体检|入职|报到|签到|候场|候考|检录|集合/u;
const AFTERNOON = /下午|晚|\bafternoon\b|\bevening\b/iu;
const WITHIN = /之间|任意|任选|什么时候|几点|\bany ?time\b|\bbetween\b/iu;
const USUAL = 60;
const UP_TO = /^[^\S\n]*(?:到|至|[-–—~]+|to|through|thru|until)[^\S\n]*$/iu;
const LONGEST_SLOT = 90;
const MOST_DAYS = 7;

/**
 * `own`: the newest message as `plainTimeText` gives it; `times`: what `readMailTimes` finds in its body;
 * `gone`: those that are off; `told`: how long it takes, when the message says.
 */
export function offeredTimes(own: string, times: readonly MailTime[], input: {
  now: number; deviceZone: string; test: boolean; gone: ReadonlySet<string>; told?: number | undefined;
}): OfferedTimes {
  const { now, deviceZone, gone, told } = input;
  const found: OfferedTimes = { times: [], windows: [], off: [], zoneOpen: false, unreadable: false };
  const longest = Math.max(told ?? 0, LONGEST_SLOT);
  const clocks = withDays(own, times.filter((item) => item.minutes && !item.deadline && !item.ends));
  const covered = new Set([...gone].map((wall) => wall.slice(0, 10)));
  for (let index = 0; index < clocks.length; index += 1) {
    const item = clocks[index]!;
    if (BESIDE.test(lineBefore(own, item.end))) continue;
    const next = clocks[index + 1];
    // "12月28日9:00至12月30日18:00" is no choice of two times, and of two zones nobody can tell whose clock this is.
    const across = next && next.index >= item.end && UP_TO.test(own.slice(item.end, next.index));
    if (across) index += 1;
    // "15:00（纽约时间02:00）" is one time told twice.
    const twice = clocks.some((other) => !item.zone !== !other.zone && meet(item, other, deviceZone));
    if (item.zone && twice && item.minutes!.length > 1) continue;
    if (across || !item.zone && !twice && clocks.some((other) => other.zone)) { found.unreadable = true; continue; }
    const joined = next && isBetween(own, item, next) ? next : undefined;
    if (joined) index += 1;
    const days = daysUpTo(own, times, item);
    const { minutes: starts } = afternoon(own, item);
    let length = item.duration ?? undefined;
    if (joined) length = afternoon(own, joined).minutes![0]! - starts![0]!;
    if (days.length === 0 || starts!.length !== 1 || item.weekdayDiffers || joined && length! <= 0) {
      found.unreadable = true;
      continue;
    }
    // "2点半到4点之间您几点方便" is a span to find a time in, however short.
    const within = clocks.length === 1 && WITHIN.test(sentenceOf(own, item.index, item.end));
    const span = length && (joined || !input.test && length > (within ? told ?? USUAL : longest));
    for (const wall of wallTimes({ ...item, days, minutes: starts })) {
      covered.add(wall.slice(0, 10));
      const { zone } = item;
      const instants = instantsOf({ ...item, days: [wall.slice(0, 10)], minutes: starts }, deviceZone);
      if (gone.has(wall)) { found.off.push(...instants); continue; }
      if (instants.length === 0) found.unreadable = true;
      if (instants.length > 1) found.zoneOpen = true;
      const minutes = span ? told : length ?? told;
      for (const instant of instants) {
        // "11:00 CET" in summer is two instants; each says which offset it takes.
        const offset = zone && instants.length > 1 ? { offset: offsetName(wall, instant) } : {};
        const offered = { instant, ...zone ? { theirs: `${wall.slice(11)} ${zone.words}` } : {}, ...offset, ...minutes ? { minutes } : {} };
        const until = span ? instant + length! * 60_000 : undefined;
        if (until ? until > now : instant > now) (until ? found.windows : found.times).push({ ...offered, ...until ? { until } : {} });
      }
    }
  }
  // "周二或周三下午3点": a day without a time of its own is a choice that cannot be listed.
  found.unreadable ||= times.some((item) => !item.minutes && !item.deadline && !item.days.some((day) => covered.has(day)));
  found.times = unique(found.times);
  found.windows = unique(found.windows);
  return found;
}

/** "10:00 GMT - 11:00 GMT" is one span: the first of the two zones is blanked, and every other place stays. */
export function withoutZoneInSpan(text: string): string {
  return text.replace(/(\d(?:[ap]m)?)( ?[A-Z]{2,4})(?=[^\S\n]*(?:[-–—~]|to|until)[^\S\n]*\d{1,2}(?:[:.]\d{2})?\s?(?:[ap]\.?m\.?)?\2(?![A-Za-z+-]))/giu,
    (whole, clock: string, zone: string) => /[ap]\.?m/iu.test(zone) ? whole : clock + " ".repeat(zone.length));
}

/** "UTC+2", "UTC+5:30": how far the written clock is ahead of the instant taken for it. */
function offsetName(wall: string, instant: number): string {
  const ahead = Math.round((Date.parse(`${wall}Z`) - instant) / 60_000);
  const [hours, minutes] = [Math.floor(Math.abs(ahead) / 60), Math.abs(ahead) % 60];
  return `UTC${ahead < 0 ? "-" : "+"}${hours}${minutes ? `:${String(minutes).padStart(2, "0")}` : ""}`;
}

function meet(one: MailTime, other: MailTime, deviceZone: string): boolean {
  const instants = instantsOf(other, deviceZone);
  return instantsOf(one, deviceZone).some((instant) => instants.includes(instant));
}

/** "10am, 11am or 2pm on January 4": the day behind the last one is that of all of them. */
function withDays(own: string, clocks: readonly MailTime[]): MailTime[] {
  const list = [...clocks];
  for (let index = list.length - 2; index >= 0; index -= 1) {
    const [item, next] = [list[index]!, list[index + 1]!];
    if (item.days.length || !next.days.length || /[。；;\n!?]|\.\s/u.test(own.slice(item.end, next.at))) continue;
    if (readClockWords(next.words)[0]?.index === 0) list[index] = { ...item, days: next.days };
  }
  return list;
}

/** "周二到周四的下午2点到6点" and "12月29日-12月31日 每天10:00" mean every day of them. No day when it is open which. */
function daysUpTo(own: string, times: readonly MailTime[], item: MailTime): string[] {
  const [last, other] = item.days;
  if (!last || other) return [];
  const first = times.find((time) => !time.minutes && time.days.length === 1 && time.end <= item.index &&
    UP_TO.test(own.slice(time.end, item.index)))?.days[0];
  const count = first ? (Date.parse(last) - Date.parse(first)) / 86_400_000 + 1 : 1;
  return count > 1 && count <= MOST_DAYS ? Array.from({ length: count }, (_, index) => addDays(first!, index)) : [last];
}

/** "between 2 PM and 5 PM", "2点和5点之间" is one span, not two times. */
function isBetween(own: string, first: MailTime, second: MailTime): boolean {
  if (!/^\s*(?:and|&|和|与)\s*\d/iu.test(own.slice(first.end, second.end))) return false;
  return /\bbetween\b[^.\n]*$/iu.test(own.slice(Math.max(0, first.end - 60), first.end)) ||
    /^\s*之间/u.test(own.slice(second.end, second.end + 4));
}

/** "下午，具体几点您看3点到5点": the half said earlier in the sentence counts. */
function afternoon(own: string, time: MailTime): MailTime {
  if (time.minutes!.length !== 2) return time;
  const sentence = own.slice(0, time.end).split(/[。\n!?]/u).at(-1)!;
  return AFTERNOON.test(sentence) ? { ...time, minutes: [time.minutes![1]!] } : time;
}

function sentenceOf(own: string, from: number, to: number): string {
  return `${own.slice(0, from).split(/[。\n!?]/u).at(-1)!} ${own.slice(to).split(/[。\n]/u)[0]!}`;
}

function lineBefore(own: string, end: number): string {
  return own.slice(0, end).split(/[。；;\n]/u).at(-1)!;
}

function unique(times: OfferedTime[]): OfferedTime[] {
  return [...new Map(times.map((item) => [`${item.instant} ${item.until ?? ""}`, item])).values()]
    .sort((left, right) => left.instant - right.instant);
}
