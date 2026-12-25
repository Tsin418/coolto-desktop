import { wallTimeOf } from "../tracker/zoned-instant.js";
import { looksLikeBulkMail } from "./mail-security.js";
import { mailSegments } from "./mail-segments.js";
import { plainTimeText, readMailTimes, wallTimes, type MailTime } from "./mail-times.js";
import type { MailInterviewInput, MailUpdateInput, NewApplicationNames } from "./mail-update-types.js";
import { chatText } from "./notice-chat-heads.js";
import { countedDeadline } from "./notice-counted.js";
import { deadlineTitle, type NoticeLanguage } from "./notice-deadline.js";
import { blankHowTo, isLastDayToChange } from "./notice-how-to.js";
import { noticeInterviewType, noticeKind, noticeRounds, noticeSentences, type NoticeKind } from "./notice-kind.js";
import { readNoticeMove, type MoveDoubt, type NoticeMove } from "./notice-move.js";
import { noticeNames } from "./notice-names.js";
import { isCalledOff, isCanceledForSure, isReopened, isSettled } from "./notice-settled.js";
import { evidence, partialNotice, type PartialNotice } from "./notice-partial.js";
import { noticeShifts } from "./notice-shift.js";
import { asksToChoose, booksTest, isOpenSpan, isTentative } from "./notice-slot-words.js";
import { instantsOf, onOwnClock, zoneFields } from "./notice-zone-fields.js";
import { simplified } from "./simplified-text.js";

/** Why a notice goes to the Agent: what it says, or when, is not certain enough to save. */
export type NoticeDoubt = "kind" | "time" | "length" | "round" | "choose" | MoveDoubt;

export interface NoticeReading {
  /** The update but for the application it belongs to; null when there is a doubt. */
  update: Omit<MailUpdateInput, "applicationRef" | "newApplication"> | null;
  names: Partial<NewApplicationNames>;
  /** Which interview a change or a cancellation is about, as far as the notice tells. */
  about: {
    roundNumber?: number; days: string[]; move?: NoticeMove;
    /** A written test, no talk. */
    test?: boolean;
    /** The times a cancellation names, `YYYY-MM-DDTHH:mm`. */
    times?: string[];
    /** The time was written for another offset and is told on this computer's clock. */
    converted?: boolean;
    /** The deadline was worked out: from when the message arrived, or from now. */
    estimated?: "received" | "now";
  };
  /** Of a notice that was not understood: what can still be told, for a time the user types. */
  partial?: PartialNotice;
  doubt: NoticeDoubt | null;
}

export type { PartialNotice };

/** Longer texts are whole conversations or newsletters. */
const LONGEST = 6_000;
const LONGEST_QUOTE = 300;
/** Not when it takes place: "13:45签到", "自24日18:00起48小时内", "9点到11点之间任选". */
const BESIDE = /体检|入职|报到|签到|候场|候考|检录|集合|自[^，,]{0,30}起|之间|任意|任选|均可/u;

/**
 * Reads a notice on this computer, without a model. Only what can be understood in one way counts;
 * everything else is left to the Agent.
 */
export function readNotice(
  source: string, input: { now: number; deviceZone: string; language?: NoticeLanguage; receivedAt?: string | undefined },
): NoticeReading {
  const wall = wallTimeOf(new Date(input.now).toISOString(), input.deviceZone);
  const today = wall.slice(0, 10);
  // Who sent a chat message and when is no time of an appointment.
  const chat = chatText(source, wall);
  const { text } = chat;
  if (text.length > LONGEST) return { update: null, names: {}, about: { days: [] }, doubt: "length" };
  const names = noticeNames(text);
  const about: NoticeReading["about"] = { days: [] };
  let partial: PartialNotice | undefined;
  const unsure = (doubt: NoticeDoubt): NoticeReading => ({ update: null, names, about, doubt, ...partial ? { partial } : {} });
  const sure = (update: NonNullable<NoticeReading["update"]>): NoticeReading => ({ update, names, about, doubt: null });
  if (looksLikeBulkMail(text)) return unsure("kind");
  const plain = plainTimeText(text);
  // Only the newest mail of a chain is news; the ones below it were answered.
  const sentOn = chat.sentOn === "unclear" ? today : chat.sentOn;
  const newest = mailSegments(plain, sentOn)[0]!;
  const lines = (from: number, to: number): string => text.split("\n")
    .slice(lineOf(plain, from), lineOf(plain, Math.max(from, to - 1)) + 1).join("\n");
  const body = lines(newest.bodyStart, newest.end);
  const sentences = noticeSentences(body);
  const own = plain.slice(newest.start, newest.end);
  const signed = signedOn(own);
  const times = readMailTimes(own, newest.sent, newest.bodyStart - newest.start).filter((item) => item.index < signed &&
    !(item.deadline && isLastDayToChange(simplified(own), item.index)));
  const events = times.filter((item) => item.minutes && !item.deadline && !item.ends);
  // "报到时间 1月5日 9:00" in an offer is the first day of work, no appointment that would cast doubt on it.
  const appointments = events.filter((item) => !/入职|报到|到岗|\bstart date\b/iu.test(quoteOf(item) ?? ""));
  const written = simplified(own);
  const moved = readNoticeMove(written, { sent: newest.sent, bodyStart: newest.bodyStart - newest.start, end: signed, times });
  // "28日的面试取消，改到29日": both times are told, so it is no cancellation.
  const told = moved?.doubt === null && moved.startsAt !== undefined && moved.move.from.days !== undefined;
  let kind = noticeKind(sentences, events.length > 0 || moved !== null, told) ??
    (noticeKind(sentences, appointments.length > 0) === "offer" ? "offer" : null);
  // "原时间…新时间…" moves an interview without a word such as 改期.
  const move = kind === "invited" || kind === "changed" ? moved : null;
  if (move) kind = "changed";
  const said = blankHowTo(written.slice(newest.bodyStart - newest.start));
  // "想从28日改到29日，你看可以吗": the user learns that it is open, not that nothing was understood.
  partial = partialNotice(kind, sentences, body);
  if (chat.sentOn === "unclear") return unsure("time");
  if (!kind && moved && moved.doubt !== "old" && !isSettled(said)) return unsure("open");
  if (!kind || kind === "rejected" && times.some((item) => item.deadline)) return unsure("kind");

  function quoteOf(time: Pick<MailTime, "index" | "end" | "words">): string | null {
    const quote = shortest(lines(newest.start + time.index, newest.start + time.end), time.words);
    return quote.length <= LONGEST_QUOTE ? quote : null;
  }
  const rounds = noticeRounds(sentences);
  const roundNumber = rounds.length === 1 ? rounds[0] : undefined;
  if (roundNumber) about.roundNumber = roundNumber;
  if (noticeInterviewType(sentences) === "assessment") about.test = true;
  // "二面改到周五，三面待定": which of them moves is not for a rule to say.
  if (rounds.length > 1 && (kind === "changed" || kind === "canceled")) return unsure("round");
  about.days = [...new Set(times.filter((item) => !item.deadline).flatMap((item) => item.days))];
  if (kind === "canceled" && events.length > 0) about.times = [...new Set(events.flatMap(wallTimes))];
  const zoneOf = (time: MailTime) => zoneFields(time, input.deviceZone);
  const deadline = deadlineOf(times.filter((item) => item.deadline), { kind, body, quoteOf, zoneOf, language: input.language ?? "zh" });
  if (deadline === "unclear") return unsure("time");
  const counted = deadline ? null : countedDeadline({
    kind, body, sentences, language: input.language ?? "zh", text: source, heads: chat.heads, now: wall,
    header: plain.slice(newest.start, newest.bodyStart), sent: newest.sent, receivedAt: input.receivedAt, deviceZone: input.deviceZone,
  });
  if (counted === "unclear") return unsure("time");
  if (counted) about.estimated = counted.from;
  const evidenceQuotes = [evidence(sentences.map((item) => item.text), kind)];
  const due = deadline ?? counted?.deadline;
  const base = { evidenceQuotes, ...due ? { deadline: due } : {} };
  switch (kind) {
    case "rejected": return sure({ change: "rejected", evidenceQuotes });
    case "offer": return sure({ change: "offer", ...base });
    // "原面试取消，请从下面选一个新时间": what matters is the choice.
    case "canceled": return asksToChoose(said) ? unsure("choose") : isCanceledForSure(said) ? sure({ change: "interview_canceled", evidenceQuotes }) : unsure("open");
    case "confirmed": return sure({ change: "application_confirmed", evidenceQuotes });
    case "screening": return sure({ change: "screening", ...base });
    // "18:00前预约笔试场次": until then a time is booked, the test itself comes later.
    case "assessment": return due && booksTest(said) ? unsure("choose") : due ? sure({ change: "screening", ...base }) : unsure("time");
    default: break;
  }
  if (move?.doubt === "old" || move?.doubt === "ampm") return unsure(move.doubt);
  if (kind === "changed" ? !isSettled(said) : isCalledOff(said)) return unsure("open");
  if (move && move.doubt) return unsure(move.doubt);
  // "那天有事，可以换一天吗", sent after the time was named, by whoever it was.
  const last = events.at(-1);
  const answer = last && chat.heads.find((head) => head.line > lineOf(plain, newest.start + last.index));
  if (answer && isReopened(blankHowTo(simplified(text.split("\n").slice(answer.line).join("\n"))))) return unsure("open");
  const event = move ? move.time ?? null : onlyTime(events, input.deviceZone);
  // Without a new time of its own, the words that say by how much are what the new one rests on.
  const timeQuote = move ? (move.span ? quoteOf(move.time ?? move.span) : shiftQuote()) : event && quoteOf(event);
  // "12月28日的面试，入职体检 12月30日 9:00": the hour belongs to something else.
  const otherDay = !move && times.some((item) => !item.minutes && !item.deadline &&
    item.days.some((day) => day >= today && !event?.days.includes(day)));
  if (!move && !event || !timeQuote || otherDay || BESIDE.test(timeQuote)) return unsure("time");
  const converted = event && !move ? onOwnClock(event, input.deviceZone) : null;
  const zone = event ? zoneOf(event) ?? converted : {};
  if (!zone) return unsure("time");
  if (converted && zone === converted) about.converted = true;
  if (move) about.move = move.move;
  const startsAt = move ? move.startsAt : about.converted ? converted!.startsAt : wallTimes(event!)[0]!;
  const extras = partial.interview;
  const duration = event?.duration ?? extras.durationMinutes;
  // "哪个时间方便", "pick a slot", "9:00-17:00": the interview waits for the user to say when.
  if (isTentative(said)) return unsure("open");
  if (asksToChoose(said) || about.test !== true && isOpenSpan(event?.duration, body)) return unsure("choose");
  const interview: MailInterviewInput = {
    timeQuote, ...zone, ...startsAt ? { startsAt } : {},
    ...extras, ...duration ? { durationMinutes: duration } : {},
  };
  return sure({ change: kind === "changed" ? "interview_changed" : "interview_invited", ...base, interview });

  function shiftQuote(): string | null {
    const [found] = noticeShifts(simplified(body));
    return found ? body.slice(found.index, found.index + found.words.length) : null;
  }
}

/** Where the date under a formal letter starts; it says when the letter was written. */
function signedOn(text: string): number {
  const last = text.trimEnd().lastIndexOf("\n") + 1;
  return last > 0 && /^[\d\s年月日号./-]{6,}$/u.test(text.slice(last)) ? last : text.length;
}

/** The one time a notice names, however often, also once per time zone; another one beside it leaves it open. */
function onlyTime(events: readonly MailTime[], deviceZone: string): MailTime | null {
  const zoned = events.find((item) => item.zone);
  if (events.length === 0 || events.some((item) => item.weekdayDiffers || item.days.length !== 1)) return null;
  if (events.every((item) => item.minutes!.length === 1) && new Set(events.flatMap(wallTimes)).size === 1) return zoned ?? events[0]!;
  // "15:00（纽约时间02:00）": the clock of this computer comes first.
  const exact = events.filter((item) => instantsOf(item, deviceZone).length === 1);
  const at = exact[0] && instantsOf(exact[0], deviceZone)[0]!;
  if (!zoned || at === undefined || !events.every((item) => instantsOf(item, deviceZone).includes(at))) return null;
  return exact.find((item) => instantsOf({ ...item, zone: null }, deviceZone)[0] === at) ?? exact[0]!;
}

function deadlineOf(due: readonly MailTime[], input: {
  kind: NoticeKind; body: string; language: NoticeLanguage;
  quoteOf(time: MailTime): string | null;
  zoneOf(time: MailTime): Pick<MailInterviewInput, "timezone" | "timezoneQuote"> | null;
}): MailUpdateInput["deadline"] | null | "unclear" {
  if (due.length === 0) return null;
  const values = new Set(due.flatMap((item) => item.minutes ? wallTimes(item) : item.days));
  const first = due.find((item) => item.zone) ?? due[0]!;
  const zone = input.zoneOf(first);
  if (values.size !== 1 || first.weekdayDiffers || !zone) return "unclear";
  const quote = input.quoteOf(first);
  const sentence = input.body.split(/[。\n]/u).find((item) => quote && item.includes(quote)) ?? quote ?? "";
  const title = deadlineTitle(input.kind, { clause: quote ?? "", sentence }, input.language);
  return quote && title ? { title, dueAt: [...values][0]!, timeQuote: quote, ...zone } : "unclear";
}

/** The clause around the words of a time, as the notice writes it. */
function shortest(source: string, words: string): string {
  const compact = (value: string): string => plainTimeText(value).replace(/\s+/gu, "");
  const wanted = compact(words);
  for (const separator of [/[，,。！!；;\n]/u, /[。！!；;\n]|(?<=[.?])\s+/u, /\n/u]) {
    const clause = source.split(separator).find((item) => compact(item).includes(wanted));
    if (clause) return clause.trim();
  }
  return source.trim();
}

function lineOf(text: string, index: number): number {
  return text.slice(0, index).split("\n").length - 1;
}
