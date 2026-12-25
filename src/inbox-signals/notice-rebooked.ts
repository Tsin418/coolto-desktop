/**
 * "The interview is off, here is a new time or a page to book one": two pieces of news in one message.
 * The words of the cancellation are set apart, so that the rest reads as what takes its place.
 */
import { wallTimeOf } from "../tracker/zoned-instant.js";
import { plainTimeText, readMailTimes, wallTimes } from "./mail-times.js";
import { chatText } from "./notice-chat-heads.js";
import { cancels, noticeRounds, noticeSentences } from "./notice-kind.js";
import { readNotice, type NoticeReading } from "./notice-reading.js";
import { isCanceledForSure } from "./notice-settled.js";
import { readSlotOffer, type SlotOffer } from "./notice-slots.js";
import { simplified } from "./simplified-text.js";

/** What the message says of the interview that is off: `days`, and `times` as `YYYY-MM-DDTHH:mm`. */
/** `test`: whether a test or a talk is off, so that one is never called off for the other. */
export interface CalledOffWords { days: string[]; times: string[]; roundNumber?: number; test: boolean }

export interface Rebooking {
  old: CalledOffWords;
  quote: string;
  /** Of what takes its place: the reading of a new time, or the times and the page to choose from. */
  reading: NoticeReading;
  offered: SlotOffer | null;
}

const PIECE = /(?:[^。！？!?；;\n，,.]|\.(?!\s))*(?:[。！？!?；;\n，,]|\.(?=\s)|$)/gu;
const ENDS = /[。！？!?；;\n.]\s*$/u;
const CONDITION = /如(?!下|期|约|上|此)|若|万一|\b(?:if|should you|unless|in case)\b/iu;
/** Words of what comes instead; without one, the other times of the message are about something else. */
const INSTEAD = /重新|新的?(?:面试)?(?:时间|安排|场次)|另行?(?:安排|预约)|另约|改|预约|选|\bnew\b|\bre-?(?:schedul|book|arrang)\w*|\banother\b|\binstead\b|\b(?:book|pick|choose|slots?)\b/iu;
const TEST = /笔试|测评|机考|\b(?:assessment|(?:online|coding|written) test)\b/iu;
const TALK = /面试(?!官)|面谈|[一二三四终初]面|\binterview(?!er)/iu;
const OF_OLD = /^\s*[（(]?\s*(?:原|originally\b|previously\b|was\b)/iu;

export function readRebooking(
  source: string, input: { now: number; deviceZone: string; language?: "zh" | "en"; receivedAt?: string | undefined; pasted: boolean },
): Rebooking | null {
  const wall = wallTimeOf(new Date(input.now).toISOString(), input.deviceZone);
  const chat = chatText(source, wall);
  if (chat.sentOn === "unclear" || chat.text.length > 6_000) return null;
  const pieces = chat.text.match(PIECE)?.filter(Boolean) ?? [];
  const off = new Set<number>();
  pieces.forEach((piece, index) => {
    const plain = simplified(piece);
    if (!cancels(plain) || CONDITION.test(plain) || !isCanceledForSure(plain)) return;
    off.add(index);
    // "原定12月28日14:00的面试，因故取消": the time stands before the word.
    for (let at = index - 1; at >= 0 && !ENDS.test(pieces[at]!) && !INSTEAD.test(pieces[at]!); at -= 1) off.add(at);
    for (let at = index + 1; at < pieces.length && !ENDS.test(pieces[at - 1]!) && OF_OLD.test(pieces[at]!); at += 1) off.add(at);
  });
  if (off.size === 0) return null;
  // One unbroken stretch, so that it can be quoted.
  let end = Math.min(...off);
  const start = end;
  while (off.has(end)) end += 1;
  const quote = pieces.slice(start, end).join("").trim().slice(0, 300);
  const rest = pieces.filter((_, index) => !off.has(index)).join("").trim();
  if (!INSTEAD.test(simplified(rest))) return null;
  // The rest still has to say what it is about and, in a bracket at its head, who writes.
  const head = /^\s*【[^】\n]{1,30}】/u.exec(chat.text)?.[0] ?? "";
  const test = TEST.test(simplified(quote)) && !TALK.test(simplified(quote));
  const about = /\p{Script=Han}/u.test(rest) ? test ? "笔试通知" : "面试通知" : test ? "Assessment notice" : "Interview notice";
  const text = `${rest.startsWith(head) ? "" : head}${about}\n${rest}`;
  const reading = readNotice(text, input);
  const change = reading.update?.change;
  const timed = (change === "interview_invited" || change === "interview_changed") && reading.update?.interview?.startsAt;
  const offered = timed ? null : readSlotOffer(text, input);
  if (!timed && !offered) return null;

  const times = readMailTimes(plainTimeText(quote), wall.slice(0, 10), 0).filter((item) => !item.deadline);
  const rounds = noticeRounds(noticeSentences(quote));
  const old: CalledOffWords = {
    days: [...new Set(times.flatMap((item) => item.days))],
    times: [...new Set(times.flatMap((item) => item.minutes ? wallTimes(item) : []))],
    ...rounds.length === 1 ? { roundNumber: rounds[0]! } : {},
    test,
  };
  // The same time again is no new one.
  if (timed && old.times.includes(reading.update!.interview!.startsAt!)) return null;
    // What is quoted on the card are words of the message, not the heading put before the rest.
  return {
    old, quote, offered,
    reading: {
      ...reading, ...reading.update ? { update: { ...reading.update, evidenceQuotes: [quote] } } : {},
      ...reading.partial ? { partial: { ...reading.partial, evidence: quote } } : {},
    },
  };
}
