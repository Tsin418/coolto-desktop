import { wallTimeOf } from "../tracker/zoned-instant.js";
import { looksLikeBulkMail } from "./mail-security.js";
import { mailSegments } from "./mail-segments.js";
import { plainTimeText, readMailTimes, wallTimes, type MailTime } from "./mail-times.js";
import type { MailInterviewInput, MailUpdateInput, NewApplicationNames } from "./mail-update-types.js";
import { AI_INTERVIEW, noticeInterviewType, noticeKind, noticeRound, noticeSentences, type NoticeKind } from "./notice-kind.js";
import { noticeNames } from "./notice-names.js";
import { noticePlace, noticeInterviewer } from "./notice-place.js";

/** Why a notice goes to the Agent: what it says, or when, is not certain enough to save. */
export type NoticeDoubt = "kind" | "time" | "length";

export interface NoticeReading {
  /** The update but for the application it belongs to; null when there is a doubt. */
  update: Omit<MailUpdateInput, "applicationRef" | "newApplication"> | null;
  names: Partial<NewApplicationNames>;
  doubt: NoticeDoubt | null;
}

/** Longer texts are whole conversations or newsletters. */
const LONGEST = 6_000;
const LONGEST_QUOTE = 300;

/**
 * Reads a notice on this computer, without a model. Only what can be understood in one way counts;
 * everything else is left to the Agent.
 */
export function readNotice(text: string, input: { now: number; deviceZone: string }): NoticeReading {
  const names = noticeNames(text);
  const unsure = (doubt: NoticeDoubt): NoticeReading => ({ update: null, names, doubt });
  if (text.length > LONGEST) return unsure("length");
  if (looksLikeBulkMail(text)) return unsure("kind");
  const today = wallTimeOf(new Date(input.now).toISOString(), input.deviceZone).slice(0, 10);
  const plain = plainTimeText(text);
  // Only the newest mail of a chain is news; the ones below it were answered.
  const newest = mailSegments(plain, today)[0]!;
  const lines = (from: number, to: number): string => text.split("\n")
    .slice(lineOf(plain, from), lineOf(plain, Math.max(from, to - 1)) + 1).join("\n");
  const body = lines(newest.bodyStart, newest.end);
  const sentences = noticeSentences(body);
  const times = readMailTimes(plain.slice(newest.start, newest.end), newest.sent, newest.bodyStart - newest.start);
  const events = times.filter((item) => item.minutes && !item.deadline && !item.ends);
  const kind = noticeKind(sentences, events.length > 0);
  if (!kind || kind === "rejected" && times.some((item) => item.deadline)) return unsure("kind");

  const quoteOf = (time: MailTime): string | null => {
    const quote = shortest(lines(newest.start + time.index, newest.start + time.end), time.words);
    return quote.length <= LONGEST_QUOTE ? quote : null;
  };
  const deadline = deadlineOf(times.filter((item) => item.deadline), kind, body, quoteOf);
  if (deadline === "unclear") return unsure("time");
  const evidenceQuotes = [evidence(sentences.map((item) => item.text), kind)];
  const base = { evidenceQuotes, ...deadline ? { deadline } : {} };
  switch (kind) {
    case "rejected": return { update: { change: "rejected", evidenceQuotes }, names, doubt: null };
    case "offer": return { update: { change: "offer", ...base }, names, doubt: null };
    case "canceled": return { update: { change: "interview_canceled", evidenceQuotes }, names, doubt: null };
    case "confirmed": return { update: { change: "application_confirmed", evidenceQuotes }, names, doubt: null };
    case "screening": return { update: { change: "screening", ...base }, names, doubt: null };
    case "assessment": return deadline ? { update: { change: "screening", ...base }, names, doubt: null } : unsure("time");
    default: break;
  }
  const event = onlyTime(events);
  const timeQuote = event && quoteOf(event);
  // "12月28日的面试，入职体检 12月30日 9:00": the hour belongs to something else.
  const otherDay = times.some((item) => !item.minutes && !item.deadline &&
    item.days.some((day) => day >= today && !event?.days.includes(day)));
  if (!event || !timeQuote || otherDay || /体检|入职|报到/u.test(timeQuote)) return unsure("time");
  const zone = event.zone ? zoneFields(event) : {};
  if (!zone) return unsure("time");
  const roundNumber = noticeRound(sentences);
  const place = noticePlace(body);
  const interviewer = noticeInterviewer(body);
  const interview: MailInterviewInput = {
    startsAt: wallTimes(event)[0]!, timeQuote, ...zone,
    ...kind === "invited" ? { interviewType: noticeInterviewType(sentences), ...roundNumber ? { roundNumber } : {} } : {},
    ...event.duration ? { durationMinutes: event.duration } : {},
    ...place ? { locationOrLink: place } : {}, ...interviewer ? { interviewer } : {},
  };
  return { update: { change: kind === "changed" ? "interview_changed" : "interview_invited", ...base, interview }, names, doubt: null };
}

/** The one time a notice names, however often; another time, day or clock beside it leaves it open. */
function onlyTime(events: readonly MailTime[]): MailTime | null {
  const [first] = events;
  if (!first || events.some((item) => item.weekdayDiffers || item.minutes!.length !== 1 || item.days.length !== 1)) return null;
  const values = new Set(events.flatMap(wallTimes));
  return values.size === 1 ? events.find((item) => item.zone) ?? first : null;
}

/** A zone with one meaning; "CST" or a bare offset is left to the Agent. */
function zoneFields(time: MailTime): Pick<MailInterviewInput, "timezone" | "timezoneQuote"> | null {
  const { meaning, words } = time.zone!;
  return meaning.zones.length === 1 && meaning.offsets.length <= 1
    ? { timezone: meaning.zones[0]!, timezoneQuote: words } : null;
}

function deadlineOf(
  due: readonly MailTime[], kind: NoticeKind, body: string, quoteOf: (time: MailTime) => string | null,
): MailUpdateInput["deadline"] | null | "unclear" {
  if (due.length === 0) return null;
  const values = new Set(due.flatMap((item) => item.minutes ? wallTimes(item) : item.days));
  const [first] = due;
  if (values.size !== 1 || first!.weekdayDiffers || first!.zone) return "unclear";
  const quote = quoteOf(first!);
  const title = deadlineTitle(kind, `${body.split(/[。\n]/u).find((item) => quote && item.includes(quote)) ?? quote}`);
  return quote && title ? { title, dueAt: [...values][0]!, timeQuote: quote } : "unclear";
}

function deadlineTitle(kind: NoticeKind, sentence: string): string | null {
  if (kind === "assessment" && AI_INTERVIEW.test(sentence)) return "完成 AI 面试";
  if (kind === "assessment" || /笔试|测评|作答|答题|assessment|\btest\b/iu.test(sentence)) return /笔试/u.test(sentence) ? "完成笔试" : "完成测评";
  if (kind === "offer") return "回复录用通知";
  if (/回复|确认|反馈|告知|reply|confirm|respond|let (?:us|me) know/iu.test(sentence)) return kind === "invited" || kind === "changed" ? "确认是否参加面试" : "回复对方";
  return null;
}

/** The shortest words that tell the news, to read on the card. */
function evidence(sentences: readonly string[], kind: NoticeKind): string {
  const tells = (item: string): boolean => noticeKind(noticeSentences(item), kind === "invited" || kind === "changed") === kind;
  const single = sentences.flatMap((item) => item.split(/，|(?<=\p{Script=Han}),/u)).map((item) => item.trim()).find(tells) ?? sentences.find(tells)
    ?? sentences.find((item) => /面试|笔试|测评|interview|assessment/iu.test(item)) ?? sentences[0]!;
  return single.slice(0, LONGEST_QUOTE);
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
