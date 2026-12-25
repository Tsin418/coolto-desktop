/** The times a message leaves to choose from: single ones, and spans to take an hour of. */
import { resolveInstant } from "../tracker/zoned-instant.js";
import { wallTimes, type MailTime } from "./mail-times.js";
import { instantsIn } from "./mail-zone-words.js";
import { noticeDuration } from "./notice-duration.js";

export interface OfferedTime {
  /** Epoch milliseconds. */
  instant: number;
  /** The end of a span to take a time of. */
  until?: number;
  minutes?: number;
  /** As the employer wrote it, when the message names a zone: "14:00 CET". */
  theirs?: string;
}

export interface OfferedTimes {
  times: OfferedTime[];
  windows: OfferedTime[];
  /** One written time can be two: "14:00 CET" in summer. */
  zoneOpen: boolean;
  /** Something that looks like a time could not be told for sure. */
  unreadable: boolean;
}

/** Not a talk: "9:00 签到", "入职体检 12月30日". */
const BESIDE = /体检|入职|报到|签到|候场|候考|检录|集合/u;
const AFTERNOON = /下午|晚|\bafternoon\b|\bevening\b/iu;
const LONGEST_SLOT = 90;

/** `own`: the newest message as `plainTimeText` gives it; `times`: what `readMailTimes` finds in its body. */
export function offeredTimes(
  own: string, times: readonly MailTime[], input: { now: number; deviceZone: string; test: boolean },
): OfferedTimes {
  const found: OfferedTimes = { times: [], windows: [], zoneOpen: false, unreadable: false };
  const fixed = Math.max(noticeDuration(own) ?? 0, LONGEST_SLOT);
  const clocks = times.filter((item) => item.minutes && !item.deadline && !item.ends);
  const covered = new Set<string>();
  for (let index = 0; index < clocks.length; index += 1) {
    const item = clocks[index]!;
    if (BESIDE.test(lineBefore(own, item.end))) continue;
    const next = clocks[index + 1];
    const joined = next && isBetween(own, item, next) ? next : undefined;
    if (joined) index += 1;
    const walls = wallTimes(afternoon(own, item));
    if (walls.length !== 1 || item.weekdayDiffers) { found.unreadable = true; continue; }
    const wall = walls[0]!;
    covered.add(wall.slice(0, 10));
    let length = item.duration ?? undefined;
    if (joined) {
      const [end] = wallTimes(afternoon(own, joined));
      length = end ? (Date.parse(`${end}Z`) - Date.parse(`${wall}Z`)) / 60_000 : undefined;
      if (!length || length <= 0) { found.unreadable = true; continue; }
    }
    const zone = item.zone;
    const instants = zone ? instantsIn(wall, zone.meaning) : [resolveInstant(wall, input.deviceZone)];
    if (instants.length === 0) { found.unreadable = true; continue; }
    if (instants.length > 1) found.zoneOpen = true;
    const theirs = zone ? { theirs: `${wall.slice(11)} ${zone.words}` } : {};
    const span = length && (joined || !input.test && length > fixed);
    for (const instant of instants) {
      if (instant <= input.now) continue;
      const offered = { instant, ...theirs };
      if (span) found.windows.push({ ...offered, until: instant + length! * 60_000 });
      else found.times.push({ ...offered, ...length ? { minutes: length } : {} });
    }
  }
  // "周二或周三下午3点": a day without a time of its own is a choice that cannot be listed.
  found.unreadable ||= times.some((item) => !item.minutes && !item.deadline && !item.days.some((day) => covered.has(day)));
  found.times = unique(found.times);
  found.windows = unique(found.windows);
  return found;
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

function lineBefore(own: string, end: number): string {
  return own.slice(0, end).split(/[。；;\n]/u).at(-1)!;
}

function unique(times: OfferedTime[]): OfferedTime[] {
  return [...new Map(times.map((item) => [`${item.instant} ${item.until ?? ""}`, item])).values()]
    .sort((left, right) => left.instant - right.instant);
}
