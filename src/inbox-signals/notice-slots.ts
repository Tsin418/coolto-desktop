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
import { noticeDuration } from "./notice-duration.js";
import { blankHowTo } from "./notice-how-to.js";
import { noticeKind, noticeSentences, noticeSubject } from "./notice-kind.js";
import { offeredTimes, withoutZoneInSpan, type OfferedTime } from "./notice-slot-times.js";
import { goneTimes, startOf } from "./notice-slot-gone.js";
import { asksToChoose, isChosen, isOpenSpan, isTentative } from "./notice-slot-words.js";
import { ownWall } from "./notice-zone-fields.js";
import { simplified } from "./simplified-text.js";

export type { OfferedTime };

export interface SlotOffer {
  kind: "times" | "window" | "zone" | "link";
  /** At most six, the first one first. */
  times: OfferedTime[];
  windows: OfferedTime[];
  /** Named as full or taken back, epoch milliseconds. */
  off: number[];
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
const WORK = /面试|初试|复试|面谈|[一二三四初终群单]面|技术面|HR面|笔试|测评|招聘|应聘|岗位|职位|\bHR\b|\binterview\w*\b|\bassessment\b|\brecruit\w*\b|\bhiring\b/iu;
/** Events an applicant can visit, and lessons about interviews. */
const EVENT = /课程|培训班|辅导|训练营|宣讲会|双选会|招聘会|直播|开放日|\b(?:career fair|info(?:rmation)? session|webinar|open day)\b/iu;
const BOOKING = /预约|场次|选择|挑选|重新(?:选|约|定)|选(?:一?个)?(?:新的?|合适的?|方便的?)?时间|\b(?:book|schedul\w*|pick|choose|select|slots?|availability)\b|calendly|cal\.com/iu;
const MEETING = /\/\/(?:meeting\.tencent|[\w.]*zoom\.us\/(?:j|my)\/|teams\.(?:microsoft|live)\.com\/(?:l\/)?meet|meet\.google|vc\.feishu|[\w.]*webex\.com\/(?:meet|join))/iu;
const SITE = /官网|介绍|简介|主页|\b(?:website|about us|careers?(?: page)?)\b/iu;
const LINKS = /https:\/\/[^\s<>"'，。；、（）()【】《》]+/giu;
/** "10:00 或 14:00" is a choice also without a question; "10:00、14:00" may be two talks of one day. */
const EITHER = /^[\s,，)）场的]*(?:或者?|还是|\bor\b|\/)(?:\s*(?:on|at))?[\s(（]*$/iu;

export function readSlotOffer(
  source: string, input: {
    now: number; deviceZone: string; receivedAt?: string | undefined;
    /** The user says that this is a notice about a job: it need not name an interview. */
    pasted?: boolean;
  },
): SlotOffer | null {
  const wall = wallTimeOf(new Date(input.now).toISOString(), input.deviceZone);
  const chat = chatText(source, wall);
  if (chat.sentOn === "unclear" || chat.text.length > LONGEST || looksLikeBulkMail(chat.text)) return null;
  const plain = withoutZoneInSpan(plainTimeText(chat.text));
  const newest = mailSegments(plain, chat.sentOn)[0]!;
  const line = (index: number): number => plain.slice(0, index).split("\n").length - 1;
  const body = chat.text.split("\n").slice(line(newest.bodyStart), line(Math.max(newest.bodyStart, newest.end - 1)) + 1).join("\n");
  const isWork = WORK.test(body);
  if (!isWork && !input.pasted) return null;
  const sentences = noticeSentences(body);
  const kind = noticeKind(sentences, true);
  if (kind === "rejected" || kind === "offer" || sentences.some((item) => EVENT.test(item.plain))) return null;

  const own = plain.slice(newest.start, newest.end);
  const times = readMailTimes(own, newest.sent, newest.bodyStart - newest.start)
    .filter((item) => item.index >= newest.bodyStart - newest.start);
  const clocks = times.filter((item) => item.minutes && !item.deadline);
  const said = blankHowTo(simplified(body));
  const asks = asksToChoose(said);
  // Taken back, and nobody can tell what: better no time than one that is off.
  const { gone, unsure } = goneTimes(blankHowTo(simplified(own)), times);
  if (unsure || kind === "canceled" && !asks || !asks && isChosen(said) && clocks.length > 1) return null;
  const test = noticeSubject(sentences) === "test";
  const found = offeredTimes(own, times, { now: input.now, deviceZone: input.deviceZone, test, gone, told: noticeDuration(body) });
  const pairs = found.times.length < 2 ? [] : clocks.slice(1).map((next, index) => {
    const item = clocks[index]!;
    return { item, next, between: own.slice(item.end, startOf(next, item.end)) };
  });
  const several = pairs.some(({ between }) => EITHER.test(between));
  // "3:30 PM Singapore / 8:30 AM London" is one talk told twice; differing, one of the two is wrong.
  const twice = pairs.length === 1 && pairs.some(({ item, next, between }) =>
    /^\s*[/(（]\s*$/u.test(between) && item.zone && next.zone && item.zone.words !== next.zone.words);
  const open = found.windows.length > 0 && (asks || isOpenSpan(maxMinutes(found.windows), body));
  const tentative = found.times.length === 1 && isTentative(said);
  if (!asks && !several && !open && !tentative && !found.zoneOpen) return null;
  const link = asks ? bookingLink(body) : undefined;
  const offer = {
    times: found.times.slice(0, MOST_TIMES), windows: found.windows.slice(0, MOST_TIMES), off: found.off,
    // A page to book on lists the times itself; a date beside it is no choice that went missing.
    unreadable: found.unreadable && clocks.length > 0 || found.times.length > MOST_TIMES, ...link ? { link } : {},
  };
  const kindOf = found.zoneOpen || twice ? "zone" : found.times.length ? "times" : link ? "link" : found.windows.length ? "window" : null;
  // Without such a word only times to choose from tell what it is; a link could be about anything.
  if (!kindOf || !isWork && !(asks && kindOf !== "link")) return null;
  const last = times.filter((item) => item.deadline && item.days.length === 1 && (item.minutes?.length ?? 1) === 1)[0];
  if (last) {
    const dueAt = last.minutes ? ownWall(wallTimes(last)[0]!, last, input.deviceZone) : last.days[0]!;
    return { kind: kindOf, ...offer, due: { dueAt, timeQuote: last.words } };
  }
  const span = kindOf === "link" ? dueIn(body) : null;
  if (!span || span === "unclear") return { kind: kindOf, ...offer };
  const from = input.receivedAt ? wallTimeOf(input.receivedAt, input.deviceZone) : wall;
  return { kind: kindOf, ...offer, estimated: true, due: { dueAt: dueAfter(from, span.minutes), timeQuote: span.words } };
}

const maxMinutes = (windows: readonly OfferedTime[]): number =>
  Math.max(0, ...windows.map((item) => (item.until! - item.instant) / 60_000));

/** The https page the words around it say to book on; never the room of the talk or the site of the employer. */
function bookingLink(body: string): string | undefined {
  const links = [...body.matchAll(LINKS)];
  return links.flatMap((match) => {
    const { url } = meetingAccess(match[0]);
    const before = body.slice(0, match.index).trimEnd().split(/[。\n]|\.\s/u).at(-1)!;
    const after = body.slice(match.index + match[0].length).split(/[。；;，,\n]/u)[0]!.slice(0, 40);
    // Of several links the words must stand right beside this one.
    const around = links.length > 1 ? before.slice(-60) : before;
    return url && !MEETING.test(url) && !SITE.test(around.slice(-12)) && BOOKING.test(`${around} ${after} ${url}`) ? [url] : [];
  })[0];
}
