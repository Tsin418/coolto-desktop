/**
 * A message that does not name the time of an interview but lets the user choose it: several times, a
 * span, or a page to book on. Read on this computer; nothing is ever chosen for the user.
 */
import { meetingAccess } from "../tracker/meeting-link.js";
import { wallTimeOf } from "../tracker/zoned-instant.js";
import { looksLikeBulkMail } from "./mail-security.js";
import { mailSegments } from "./mail-segments.js";
import { plainTimeText, readMailTimes, wallTimes } from "./mail-times.js";
import { chatText } from "./notice-chat-heads.js";
import { dueAfter, dueIn } from "./notice-due-in.js";
import { blankHowTo } from "./notice-how-to.js";
import { noticeKind, noticeSentences, noticeSubject } from "./notice-kind.js";
import { offeredTimes, type OfferedTime } from "./notice-slot-times.js";
import { asksToChoose, isOpenSpan } from "./notice-slot-words.js";
import { simplified } from "./simplified-text.js";

export type { OfferedTime };

export interface SlotOffer {
  kind: "times" | "window" | "zone" | "link";
  /** At most six, the first one first. */
  times: OfferedTime[];
  windows: OfferedTime[];
  /** Where to book, or to choose among more. */
  link?: string;
  /** The last moment to book, on this computer's clock: `YYYY-MM-DDTHH:mm` or a day. */
  due?: { dueAt: string; timeQuote: string };
  /** Counted from "48小时内" and the like. */
  estimated?: boolean;
  /** Some written time is not in the list. */
  unreadable: boolean;
}

export const MOST_TIMES = 6;
const LONGEST = 6_000;
const WORK = /面试|初试|复试|面谈|[一二三四终]面|笔试|测评|招聘|应聘|岗位|职位|\bHR\b|\binterview\w*\b|\bassessment\b|\brecruit\w*\b|\bhiring\b/iu;
/** Events an applicant can visit, and lessons about interviews. */
const EVENT = /课程|培训班|辅导|训练营|宣讲会|双选会|招聘会|直播|开放日|\b(?:career fair|info(?:rmation)? session|webinar|open day)\b/iu;
const BOOKING = /预约|场次|选择|挑选|\b(?:book|schedul\w*|pick|choose|select|slots?|availability)\b|calendly|cal\.com/iu;
const LINKS = /https:\/\/[^\s<>"'，。；、（）()【】《》]+/giu;
/** "10:00 或 14:00" is a choice also without a question. */
const EITHER = /(?:或者?|、|\bor\b)\s*(?=\d|[上下中]午|周|星期)/iu;

export function readSlotOffer(
  source: string, input: { now: number; deviceZone: string; receivedAt?: string | undefined },
): SlotOffer | null {
  const wall = wallTimeOf(new Date(input.now).toISOString(), input.deviceZone);
  const chat = chatText(source, wall);
  if (chat.sentOn === "unclear" || chat.text.length > LONGEST || looksLikeBulkMail(chat.text)) return null;
  const plain = plainTimeText(chat.text);
  const newest = mailSegments(plain, chat.sentOn)[0]!;
  const line = (index: number): number => plain.slice(0, index).split("\n").length - 1;
  const body = chat.text.split("\n").slice(line(newest.bodyStart), line(Math.max(newest.bodyStart, newest.end - 1)) + 1).join("\n");
  if (!WORK.test(body)) return null;
  const sentences = noticeSentences(body);
  const kind = noticeKind(sentences, true);
  if (kind === "rejected" || kind === "offer" || kind === "canceled" || sentences.some((item) => EVENT.test(item.plain))) return null;

  const own = plain.slice(newest.start, newest.end);
  const times = readMailTimes(own, newest.sent, newest.bodyStart - newest.start)
    .filter((item) => item.index >= newest.bodyStart - newest.start);
  const test = noticeSubject(sentences) === "test";
  const found = offeredTimes(own, times, { now: input.now, deviceZone: input.deviceZone, test });
  const said = blankHowTo(simplified(body));
  const asks = asksToChoose(said);
  const several = found.times.length > 1 && EITHER.test(plain);
  const open = found.windows.length > 0 && (asks || isOpenSpan(maxMinutes(found.windows), body));
  if (!asks && !several && !open && !found.zoneOpen) return null;
  const link = bookingLink(body, asks);
  const offer = {
    times: found.times.slice(0, MOST_TIMES), windows: found.windows.slice(0, MOST_TIMES),
    unreadable: found.unreadable || found.times.length > MOST_TIMES, ...link ? { link } : {},
  };
  const kindOf = found.zoneOpen ? "zone" : found.times.length ? "times" : link ? "link" : found.windows.length ? "window" : null;
  if (!kindOf) return null;
  const last = times.filter((item) => item.deadline && item.days.length === 1 && (item.minutes?.length ?? 1) === 1)[0];
  if (last) {
    return { kind: kindOf, ...offer, due: { dueAt: last.minutes ? wallTimes(last)[0]! : last.days[0]!, timeQuote: last.words } };
  }
  const span = kindOf === "link" ? dueIn(body) : null;
  if (!span || span === "unclear") return { kind: kindOf, ...offer };
  const from = input.receivedAt ? wallTimeOf(input.receivedAt, input.deviceZone) : wall;
  return { kind: kindOf, ...offer, estimated: true, due: { dueAt: dueAfter(from, span.minutes), timeQuote: span.words } };
}

const maxMinutes = (windows: readonly OfferedTime[]): number =>
  Math.max(0, ...windows.map((item) => (item.until! - item.instant) / 60_000));

/** The https page the words around it say to book on. */
function bookingLink(body: string, asks: boolean): string | undefined {
  const links = [...body.matchAll(LINKS)].flatMap((match) => {
    const { url } = meetingAccess(match[0]);
    const before = body.slice(Math.max(0, match.index - 60), match.index).split(/[。\n]/u).at(-1)!;
    return url ? [{ url, booking: BOOKING.test(before) || BOOKING.test(url) }] : [];
  });
  return links.find((item) => item.booking)?.url ?? (asks && links.length === 1 ? links[0]!.url : undefined);
}
