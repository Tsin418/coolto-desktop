import { wallTimeOf } from "../tracker/zoned-instant.js";
import { mailSegments, type MailSegment } from "./mail-segments.js";
import { addDays } from "./mail-date-words.js";
import { plainTimeText, readMailTimes, wallTimes, type MailTime } from "./mail-times.js";
import type { MailUpdateNote } from "./mail-update-types.js";
import { instantsIn, readZoneWords } from "./mail-zone-words.js";
import { blankHowTo } from "./notice-how-to.js";
import { asksToChoose, isOpenSpan, isTentative } from "./notice-slot-words.js";
import { simplified } from "./simplified-text.js";

export interface MailTimeCheck {
  /** Why the value cannot come from these words; null when it fits or the words cannot be read. */
  problem: string | null;
  notes: MailUpdateNote[];
  /** The mail names the time zone next to this time. */
  zoneStated: boolean;
  /** Minutes of a written range such as 14:00-15:00. */
  duration: number | null;
  /** The words ask the user to pick the time, so none is settled yet. */
  open?: boolean;
}
export const TIME_NOT_SET = "原文是在让你选时间（或只给了一段时间），面试时间还没定下来，请先问用户选哪个";
export interface MailTimeInput {
  source: string;
  /** The words the time was read from; without them it is any time of the newest mail. */
  quote?: string;
  /** The value to check: an instant, or a day alone. */
  instant: number | null;
  day: string;
  timezone: string;
  timezoneQuote?: string | undefined;
  deviceZone: string;
  now: number;
  /** What takes place at that time, or has to be done by then. */
  kind: "event" | "deadline";
  /** A time the tracker already holds: a mail that moves an interview names it too. */
  known?: string | null;
  /** Minutes the interview takes, as the Agent read it. */
  duration?: number | undefined;
  /** The user has said which one of several times it is. */
  chosen?: boolean;
  /** The day a chat message was sent, for a text without mail headers. */
  sentOn?: string | undefined;
}

interface Place { segment: MailSegment; from: number; to: number }

/** Compares a date and time with the words they were read from, as of the day that mail was sent. */
export function checkMailTime(input: MailTimeInput): MailTimeCheck {
  const today = wallTimeOf(new Date(input.now).toISOString(), input.deviceZone).slice(0, 10);
  const plain = plainTimeText(input.source);
  const segments = mailSegments(plain, input.sentOn ?? today);
  const place = input.quote === undefined ? wholeMail(plain, segments) : locate(plain, segments, input.quote);
  const none: MailTimeCheck = { problem: null, notes: [], zoneStated: false, duration: null };
  if (!place) return none;
  const bodyStart = place.segment.bodyStart - place.segment.start;
  const all = readMailTimes(plain.slice(place.segment.start, place.segment.end), place.segment.sent, bodyStart);
  const quoted = all.filter((item) => item.index < place.to && item.end > place.from);
  const fail = (problem: string): MailTimeCheck =>
    ({ ...none, problem, zoneStated: quoted.some((item) => item.zone !== null) });
  if (quoted.length === 0) return none;
  const sent = place.segment.sent;
  if (input.instant === null) {
    return quoted.some((item) => item.days.includes(input.day)) ? none
      : fail(`邮件写的是“${quoted[0]!.words}”（邮件日期 ${sent}），应为 ${quoted.flatMap((item) => item.days).join(" 或 ")}`);
  }
  const timed = quoted.filter((item) => item.minutes);
  if (timed.length === 0) {
    return input.quote === undefined || /\d|past|quarter|half|clock|半|刻/iu.test(rest(input.quote, quoted)) ? none
      : fail(`“${input.quote.slice(0, 80)}”里没有写几点，时间请留空，不要自己补`);
  }
  const wall = wallTimeOf(new Date(input.instant).toISOString(), input.timezone);
  const matches = timed.filter((item) => fits(item, input.instant!, wall, dayChoices(item, quoted, all, sent, wall)));
  if (matches.length === 0) return fail(readingText(timed[0]!, dayChoices(timed[0]!, quoted, all, sent, wall), sent, input.timezone));
  if (input.kind === "event" && matches.every((item) => item.deadline)) {
    return fail(`“${matches[0]!.words}”是截止时间，不是面试时间`);
  }
  const stated = input.timezoneQuote && !matches.some((item) => item.zone) ? readZoneWords(plainTimeText(input.timezoneQuote))[0] : undefined;
  if (stated && !instantsIn(wall, stated.meaning).includes(input.instant)) {
    return fail(`timezone ${input.timezone} 和邮件写的时区“${stated.words}”不一致`);
  }
  if (input.kind === "event" && newerTime(plain, segments, place.segment)) {
    return fail("这段时间出自下方引用的更早邮件；请以上面新邮件写的时间为准");
  }
  const match = matches.find((item) => !item.ends) ?? matches[0]!;
  const others = all.filter((item) => item.index >= bodyStart &&
    item.minutes && !item.deadline && !item.ends && item.days.some((day) => day >= sent));
  const duration = match.duration ?? durationToEnd(match, all);
  const body = plain.slice(place.segment.bodyStart, place.segment.end);
  // Kept apart from `problem`: the time was read right, but the user has yet to pick it.
  const said = blankHowTo(simplified(body));
  const open = input.kind === "event" && (asksToChoose(said) || isTentative(said) ||
    !/笔试|测评|assessment/iu.test(body) && isOpenSpan(duration, body));
  return {
    problem: null, duration, zoneStated: match.zone !== null, ...open ? { open } : {},
    notes: input.kind === "event" ? doubts(match, others, input, wall) : [],
  };
}

function doubts(match: MailTime, others: readonly MailTime[], input: MailTimeInput, wall: string): MailUpdateNote[] {
  const instants = match.zone && match.days.length > 0 ? instantsIn(wall, match.zone.meaning) : [];
  const known = input.known ? wallTimeOf(input.known, input.timezone) : "";
  const minutesLater = (value: string): number => (Date.parse(`${value}:00Z`) - Date.parse(`${wall}:00Z`)) / 60_000;
  // The talks of one interview day follow each other within its length.
  const sameVisit = (item: MailTime): boolean => wallTimes(item).some((value) =>
    minutesLater(value) > 0 && minutesLater(value) < (input.duration ?? 0));
  const several = others.some((item) => !fits(item, input.instant!, wall, item.days) &&
    !wallTimes(item).includes(known) && !sameVisit(item));
  return [
    ...match.weekdayDiffers ? ["weekday_differs" as const] : [],
    ...match.days.length > 1 ? ["date_unclear" as const] : [],
    ...(match.minutes?.length ?? 0) > 1 ? ["clock_unclear" as const] : [],
    ...instants.length > 1 ? ["zone_unclear" as const] : [],
    ...several && !input.chosen ? ["several_times" as const] : [],
  ];
}

/** Start and end on two lines of their own, as in an invitation. */
function durationToEnd(start: MailTime, all: readonly MailTime[]): number | null {
  const end = all.find((item) => item.ends && item.index > start.index);
  const [from, to] = [start, end].map((item) => item ? Date.parse(`${wallTimes(item)[0] ?? ""}:00Z`) : Number.NaN);
  const minutes = (to! - from!) / 60_000;
  return minutes > 0 && minutes <= 720 ? minutes : null;
}

/** A clock whose date stands elsewhere in the mail: that date, when there is only one. */
function dayChoices(
  time: MailTime, quoted: readonly MailTime[], all: readonly MailTime[], sent: string, wall: string,
): string[] {
  if (time.days.length > 0) return time.days;
  const beside = quoted.flatMap((item) => item.days);
  if (beside.length > 0) return beside;
  const anywhere = [...new Set(all.filter((item) => !item.deadline).flatMap((item) => item.days))]
    .filter((day) => day >= sent);
  if (anywhere.length === 1) return anywhere;
  // 24:00 of a day is written as 00:00 of the next one.
  return [time.minutes?.includes(1440) ? addDays(wall.slice(0, 10), -1) : wall.slice(0, 10)];
}

function fits(time: MailTime, instant: number, wall: string, days: readonly string[]): boolean {
  return wallTimes({ ...time, days: [...days] }).some((value) => time.zone
    ? instantsIn(value, time.zone.meaning).includes(instant) : value === wall);
}

function readingText(time: MailTime, days: readonly string[], sent: string, timezone: string): string {
  const values = wallTimes({ ...time, days: [...days] }).map((item) => item.replace("T", " ")).join(" 或 ");
  return `邮件写的是“${time.words}”（邮件日期 ${sent}），应为 ${values}${time.zone
    ? `，时区是邮件写明的“${time.zone.words}”；请填写对应的 timezone 和 timezoneQuote（现在是 ${timezone}）` : ""}`;
}

/** The newest mail that names a time at all: a forwarded one stands below the words of who sent it on. */
function wholeMail(plain: string, segments: readonly MailSegment[]): Place | null {
  const segment = segments.find((item) => readMailTimes(plain.slice(item.bodyStart, item.end), item.sent)
    .some((time) => time.minutes && !time.deadline));
  return segment ? { segment, from: segment.bodyStart - segment.start, to: segment.end - segment.start } : null;
}

/** The segment the quote stands in, and where; the newest mail comes first. */
function locate(plain: string, segments: readonly MailSegment[], quote: string): Place | null {
  const wanted = plainTimeText(quote).replace(/\s+/gu, "").toLowerCase();
  if (!wanted) return null;
  for (const segment of segments) {
    const text = plain.slice(segment.start, segment.end);
    const places: number[] = [];
    let compact = "";
    for (let index = 0; index < text.length; index += 1) {
      const character = text[index]!;
      if (/\s/u.test(character)) continue;
      compact += character.toLowerCase().slice(0, 1);
      places.push(index);
    }
    const at = compact.indexOf(wanted);
    if (at >= 0) return { segment, from: places[at]!, to: places[at + wanted.length - 1]! + 1 };
  }
  return null;
}

/** Whether a newer mail above this one names a time itself. */
function newerTime(plain: string, segments: readonly MailSegment[], segment: MailSegment): boolean {
  return segments.slice(0, segments.indexOf(segment)).some((item) =>
    readMailTimes(plain.slice(item.bodyStart, item.end), item.sent)
      .some((time) => time.minutes && time.days.length > 0 && !time.deadline));
}

function rest(quote: string, times: readonly MailTime[]): string {
  return times.reduce((text, item) => text.replace(item.words.replace(/\s+/gu, ""), ""),
    plainTimeText(quote).replace(/\s+/gu, ""));
}
