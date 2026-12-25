import { readClockWords } from "./mail-clock-words.js";
import { addDays, readDateWords } from "./mail-date-words.js";
import { inMailStamp } from "./mail-segments.js";
import type { MailTime } from "./mail-times.js";
import {
  OLD_BEFORE, FROM_BEFORE, FROM_AFTER, NEW_BEFORE, PUT_OFF_BEFORE, ITS_INTERVIEW,
  NEW_LABEL, LATER, PUT_OFF, OLD_AFTER, DAY_OF_MOVED, PUT_OFF_LATER,
  IF_ASKED, ONLY_IF, CONTACT, OTHER_DAY, SAME_CLOCK, ARROW_AFTER, ARROW_BEFORE, CHANGE, NEW_AFTER, OTHER_HALF,
} from "./notice-move-words.js";
import { readZoneWords } from "./mail-zone-words.js";
import { blankHowTo } from "./notice-how-to.js";
import { movesOther } from "./notice-settled.js";
import { noticeShift } from "./notice-shift.js";

/** The old side of a moved interview, as far as the notice writes it. */
/** `days`: more than one when the words leave open which day is meant, such as "周四" on a Thursday. */
export interface NoticeOldTime { days?: string[]; minutes?: number[] }
export interface NoticeMove {
  from: NoticeOldTime;
  /** The new clock, when the notice names no day for it: the day is that of the saved interview. */
  clock?: number;
  /** Minutes the interview moves by, when the new time is not written. */
  shift?: number;
}
/**
 * `old`: only the old time; `sides`: which is which is not certain; `ampm`: morning or afternoon;
 * `open`: whether it moves, or to when, is not settled; `time`: something else than the interview moves.
 */
export type MoveDoubt = "old" | "sides" | "ampm" | "open" | "time";

export type MoveReading =
  | { doubt: MoveDoubt }
  | {
    doubt: null; move: NoticeMove;
    /** `YYYY-MM-DDTHH:mm`, when the notice tells it. */
    startsAt?: string;
    /** The new time with its zone, and where the words of the new side stand. */
    time?: MailTime;
    span?: { index: number; end: number; words: string };
  };

export interface Mention { head: number; end: number; days: string[]; minutes: number[] | null; weekdayDiffers: boolean }

/**
 * Which time of a notice is the old one and which the new one. Null when it says nothing of an old
 * time or an amount. `text` is the newest mail, simplified, as plain numbers; only words that say
 * which is which count.
 */
export function readNoticeMove(
  text: string, input: { sent: string; bodyStart: number; end: number; times: readonly MailTime[] },
): MoveReading | null {
  // "from 2pm to 4:30pm" is a move, not a range; the mark keeps every position.
  const source = blankZones(blankHowTo(text.slice(0, input.end)))
    .replace(/(\b(?:moved?|rescheduled?|changed?|postponed|pushed back|brought forward|shifted)\b(?:(?!\.\s+[A-Z])[^\n]){0,60}?)(?<!\bdue) to\b/gu, "$1;to");
  // "请于12月26日18:00前回复" is no time of the interview.
  const due = input.times.filter((item) => item.deadline);
  const all = mentions(source, input).filter((item) => !due.some((time) => time.index < item.end && time.end > item.head));
  const shift = noticeShift(source);
  const sides = { old: [] as Mention[], new: [] as Mention[], other: [] as Mention[] };
  const changes = CHANGE.test(source);
  all.forEach((item, index) => {
    const before = source.slice(Math.max(all[index - 1]?.end ?? 0, item.head - 48), item.head);
    const after = source.slice(item.end, Math.min(all[index + 1]?.head ?? source.length, item.end + 48));
    const side = OLD_BEFORE.test(before) || FROM_BEFORE.test(before) && FROM_AFTER.test(after) || changes && ARROW_AFTER.test(after) ||
        /\bfrom\s*$/iu.test(before) && /;to\b[^.\n]*$/u.test(source.slice(0, item.head)) ? "old"
      : NEW_BEFORE.test(before) || changes && ARROW_BEFORE.test(before) || NEW_AFTER.test(after) ? "new" : OLD_AFTER.test(after) || !item.minutes && DAY_OF_MOVED.test(after) ||
        PUT_OFF_BEFORE.test(before) && ITS_INTERVIEW.test(after) ? "old" : NEW_LABEL.test(before) ? "new"
      : item.minutes && putOffLater(source.slice(item.end, all[index + 1]?.head ?? source.length)) ? "old" : "other";
    if (side === "other" && item.minutes && item.days.length === 0 && CONTACT.test(clauseAt(source, item.head) + after.split(/[，。；\n]/u)[0]!)) return;
    sides[side].push(item);
  });
  if (sides.new.length === 0 && PUT_OFF.test(source) && LATER.test(source)) return { doubt: "old" };
  if (sides.old.length === 0 && shift === null) return null;
  if (shift === "unclear") return { doubt: "open" };
  const between = (item: Mention): string => {
    const before = Math.max(item.head - clauseAt(source, item.head).length, ...all.filter((other) => other.end <= item.head).map((other) => other.end));
    return source.slice(before, item.head).split(/[，,]/u).at(-1)!;
  };
  if ([...sides.old, ...sides.new].some((item) => movesOther(between(item)))) return { doubt: "time" };
  if (sides.new.some((item) => ONLY_IF.test(clauseAt(source, item.head)))) return { doubt: "open" };
  const days = only(sides.old.flatMap((item) => item.days.length ? [item.days.join(",")] : []));
  const clocks = only(sides.old.flatMap((item) => item.minutes ? [item.minutes.join(",")] : []));
  if (days === "several" || clocks === "several") return { doubt: "sides" };
  const from: NoticeOldTime = { ...days ? { days: days.split(",") } : {}, ...clocks ? { minutes: clocks.split(",").map(Number) } : {} };
  const oldDay = from.days?.length === 1 ? from.days[0] : undefined;
  if (sides.new.length === 0) {
    if (sides.other.some((item) => item.minutes)) return { doubt: "sides" };
    if (shift === null) return { doubt: "old" };
    if (OTHER_HALF.test(source)) return { doubt: "open" };
    const known = oldDay && from.minutes?.length === 1;
    return { doubt: null, move: { from, shift }, ...known ? { startsAt: wall(oldDay, from.minutes![0]! + shift) } : {} };
  }
  const newDay = only(sides.new.flatMap((item) => item.days));
  const written = only(sides.new.flatMap((item) => item.minutes ? [item.minutes.join(",")] : []));
  if (newDay === "several" || written === "several") return { doubt: "sides" };
  if (sides.new.some((item) => item.weekdayDiffers)) return { doubt: "sides" };
  const values = written ? written.split(",").map(Number)
    : SAME_CLOCK.test(source) && from.minutes ? from.minutes : null;
  if (!values) return { doubt: "sides" };
  if (values.length !== 1) return { doubt: "ampm" };
  const clock = values[0]!;
  if (!newDay && OTHER_DAY.test(source.slice(input.bodyStart))) return { doubt: "sides" };
  const day = newDay ?? oldDay;
  // "周四的面试改到4点" on a Thursday: the new day would be a guess.
  if (!newDay && !oldDay && from.days) return { doubt: "sides" };
  const agrees = (item: Mention): boolean => (item.days.length === 0 || item.days.length === 1 && item.days[0] === day) &&
    (!item.minutes || item.minutes.length === 1 && item.minutes[0] === clock);
  if (!sides.other.every(agrees)) return { doubt: "sides" };
  if (day === oldDay && from.minutes?.includes(clock)) return { doubt: "sides" };
  const startsAt = day ? wall(day, clock) : undefined;
  if (shift !== null && startsAt && oldDay && from.minutes?.length === 1 && wall(oldDay, from.minutes[0]! + shift) !== startsAt) {
    return { doubt: "sides" };
  }
  const named = sides.new.find((item) => item.minutes) ?? sides.new[0]!;
  const time = input.times.find((item) => item.minutes && item.index < named.end && item.end > named.head && item.zone)
    ?? input.times.find((item) => item.minutes && item.index < named.end && item.end > named.head);
  return {
    doubt: null, move: { from, ...day ? {} : { clock } }, ...startsAt ? { startsAt } : {},
    ...time ? { time } : {}, span: { index: named.head, end: named.end, words: text.slice(named.head, named.end) },
  };
}

/** "from 2pm PT to 4pm PT": the zone stands between a time and the words that say which one it is. */
function blankZones(text: string): string {
  return readZoneWords(text).reduce((rest, { index, end }) => `${rest.slice(0, index)}${" ".repeat(end - index)}${rest.slice(end)}`, text);
}

/** Every day and clock, a date together with the clock that stands right beside it. */
export function mentions(text: string, input: { sent: string; bodyStart: number }): Mention[] {
  const stamped = (index: number): boolean => inMailStamp(text, input.bodyStart, index);
  const dates = readDateWords(text, input.sent).filter((item) => !stamped(item.index));
  const used = new Set<number>();
  let previous = 0;
  const found: Mention[] = [];
  for (const clock of readClockWords(text)) {
    if (stamped(clock.index)) continue;
    const date = dates.find((item) => !used.has(item.index) && item.end <= clock.index && item.index >= previous &&
      /^[日号]?(?:\s*\([一二三四五六日天]\))?[\s,()·-]*(?:at\s+)?$/iu.test(text.slice(item.end, clock.index))) ??
      dates.find((item) => !used.has(item.index) && item.index >= clock.end &&
        /^\s*(?:,|on\b)?\s*$/iu.test(text.slice(clock.end, item.index)));
    if (date) used.add(date.index);
    previous = Math.max(clock.end, date?.end ?? 0);
    found.push({
      head: Math.min(clock.index, date?.index ?? clock.index), end: previous, days: date?.days ?? [],
      minutes: clock.minutes, weekdayDiffers: date !== undefined && (date.weekdayDiffers === true || otherWeekday(text, date)),
    });
  }
  for (const date of dates) {
    if (!used.has(date.index)) {
      found.push({ head: date.index, end: date.end, days: date.days, minutes: null, weekdayDiffers: date.weekdayDiffers === true });
    }
  }
  return found.sort((left, right) => left.head - right.head);
}

/** "12/29(二)", as Taiwanese mails write it. */
function otherWeekday(text: string, { end, days }: { end: number; days: string[] }): boolean {
  const weekday = /^\s*\(([一二三四五六日天])\)/u.exec(text.slice(end, end + 6))?.[1];
  return weekday !== undefined && !days.some((day) => new Date(`${day}T00:00:00Z`).getUTCDay() === "日一二三四五六天".indexOf(weekday) % 7);
}

/** Of the rest of the sentence; "如需改期请联系我们" only offers it. */
function putOffLater(after: string): boolean {
  return after.split(/[。；！？\n!?]|\.(?=\s)/u)[0]!.split(/[，,]/u).some((clause) => PUT_OFF_LATER.test(clause) && !IF_ASKED.test(clause));
}

function only(values: readonly string[]): string | null | "several" {
  const set = new Set(values);
  return set.size > 1 ? "several" : values[0] ?? null;
}

export function wall(day: string, minutes: number): string {
  const rest = ((minutes % 1440) + 1440) % 1440;
  return `${addDays(day, Math.floor(minutes / 1440))}T${String(Math.floor(rest / 60)).padStart(2, "0")}:${String(rest % 60).padStart(2, "0")}`;
}

function clauseAt(text: string, index: number): string {
  const start = Math.max(...["。", "\n", "；"].map((mark) => text.lastIndexOf(mark, index))) + 1;
  return text.slice(start, index);
}
