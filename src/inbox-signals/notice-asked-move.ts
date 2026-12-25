/**
 * "能不能提前到上午十一点？" "Could we push it to 2pm or 3pm?": the other side asks to move the interview.
 * Nothing is moved by the question; the times are listed for the user to answer.
 */
import { wallTimeOf } from "../tracker/zoned-instant.js";
import { looksLikeBulkMail } from "./mail-security.js";
import { mailSegments } from "./mail-segments.js";
import { plainTimeText } from "./mail-times.js";
import { readZoneWords } from "./mail-zone-words.js";
import { chatText } from "./notice-chat-heads.js";
import { blankHowTo } from "./notice-how-to.js";
import { mentions, type NoticeOldTime } from "./notice-move.js";
import { simplified } from "./simplified-text.js";

/** One time they ask for; a part they leave out is null. */
export interface AskedTime { day: string | null; minutes: number | null }
export interface AskedMove {
  /** The time that is set, as far as the question tells it. */
  from: NoticeOldTime;
  proposed: AskedTime[];
  quote: string;
}

const SENTENCE = /(?:[^。！!\n.?？]|\.(?!\s))+[?？]?/gu;
const ZH_ASK = /能不能|(?<!不)能[^，,。？?]{0,20}(?:吗|么|嘛|不(?=\s*[？?]?$))|能否|可不可以|可否|是否(?:可以|方便|能)|(?:可以|行|方便|合适|OK)[^。？?]{0,30}(?:吗|么|嘛)|您看|你看|哪(?:天|个时间)(?:可以|方便|合适)|行不行|好不好/iu;
/** The last words before the time that is asked for. */
const ZH_TO = /(?:提前|推迟|推后|延后|延期|改期|改|挪|调整|调|换|移|推)(?:一下)?(?:时间)?(?:到|至|成|为|在)/u;
const EN_ASK = /\b(?:could|can|may|would|shall|is it possible|are you able|any chance)\b[^?]*?\b(?:push|move|mov|reschedul\w*|bring|change|shift|postpone)\b[^?]*?\b(?:to|until)\b/iu;
/** "Could you do 4pm instead of 2pm on Dec 30?": here the time that is set comes last. */
const EN_INSTEAD = /\b(?:could|can|would|will|are|is|does|do|(?:how|what) about)\b[^?]*?\binstead\b(?: of\b)?/iu;
/** What the user wrote, and what is only offered in case. */
const OWN_WISH = /我(?:能|可不可以|可否|可以|想)|\b(?:can|could|may) I\b/iu;
const IN_CASE = /如(?:果|需|有)|若|\b(?:if|should you|unless)\b/iu;
/** Nobody is asked to come at four in the morning. */
const [DAY_FROM, DAY_UNTIL] = [8 * 60, 20 * 60];
/** Other things than the interview move too. */
const OTHER = /截止|结果|反馈|入职|到岗|报到|提交|宣讲|到场|到达|签到|午餐|午饭|聚餐|薪[资酬]|\b(?:deadline|start date|results?|submission|onboarding|arrival|arrive|check[- ]?in|lunch|dinner|salary)\b/iu;
const WORK = /面试|笔试|测评|面谈|[一二三四五初终群单]面|招聘|应聘|岗位|\bHR\b|\binterview\w*\b|\bassessment\b/iu;

export function readAskedMove(
  source: string, input: { now: number; deviceZone: string; pasted: boolean },
): AskedMove | null {
  const wall = wallTimeOf(new Date(input.now).toISOString(), input.deviceZone);
  const chat = chatText(source, wall);
  if (chat.sentOn === "unclear" || chat.text.length > 6_000 || looksLikeBulkMail(chat.text)) return null;
  const sent = mailSegments(plainTimeText(chat.text), chat.sentOn)[0]!.sent;
  if (!input.pasted && !WORK.test(chat.text)) return null;
  let before: ReturnType<typeof mentions> = [];
  for (const raw of chat.text.match(SENTENCE) ?? []) {
    const sentence = raw.trim();
    const plain = blankHowTo(simplified(plainTimeText(sentence)));
    const english = EN_ASK.exec(plain);
    const chinese = ZH_ASK.test(plain) ? ZH_TO.exec(plain) : null;
    const swapped = english ? null : EN_INSTEAD.exec(plain);
    const marker = english ?? swapped ?? chinese;
    if (!marker || OWN_WISH.test(plain) || IN_CASE.test(plain) || OTHER.test(plain)) {
      before = [...before, ...mentions(plain, { sent, bodyStart: 0 })];
      continue;
    }
    // A time of another zone is left to the user.
    if (readZoneWords(plain).length) return null;
    const split = marker.index + marker[0].length;
    // "from 11am to 2pm" is no range here; the mark keeps every position.
    const text = english ? `${plain.slice(0, split - 3)};${plain.slice(split - 2)}` : plain;
    const all = mentions(text.slice(0, split) + sharedHalf(text.slice(split)), { sent, bodyStart: 0 });
    const after = all.filter((item) => swapped ? item.end <= split : item.head >= split - 2);
    const old = all.filter((item) => !after.includes(item));
    return askedFrom(old.length ? old : before, after, sentence);
  }
  return null;
}

/** "下午两点或者三点": the second hour is of the same half of the day. */
function sharedHalf(asked: string): string {
  return asked.replace(/(下午|晚上|上午|早上)([^或还，,。]{1,8}点半?)(或者|或|还是)(?=[0-9一二两三四五六七八九十]{1,3}点)/gu, "$1$2$3$1");
}

function askedFrom(
  old: ReturnType<typeof mentions>, after: ReturnType<typeof mentions>, quote: string,
): AskedMove | null {
  const days = [...new Set(old.flatMap((item) => item.days))];
  const clocks = [...new Set(old.flatMap((item) => item.minutes?.join(",") ?? []))];
  if (days.length > 1 || clocks.length > 1 || [...old, ...after].some((item) => item.weekdayDiffers || item.days.length > 1)) return null;
  const from: NoticeOldTime = { ...days.length ? { days } : {}, ...clocks.length ? { minutes: clocks[0]!.split(",").map(Number) } : {} };
  let day: string | null = days[0] ?? null;
  const proposed = after.map((item): AskedTime => {
    day = item.days[0] ?? day;
    // Morning or afternoon not said: only one of them can be meant, or the user fills it in.
    const hours = item.minutes?.length === 2 ? item.minutes.filter((at) => at >= DAY_FROM && at <= DAY_UNTIL) : item.minutes;
    return { day, minutes: hours?.length === 1 ? hours[0]! : null };
  });
  const same = (time: AskedTime): boolean => time.day === (days[0] ?? null) && from.minutes?.length === 1 && time.minutes === from.minutes[0];
  const news = proposed.filter((time) => (time.day || time.minutes !== null) && !same(time));
  return news.length ? { from, proposed: news, quote: quote.slice(0, 300) } : null;
}
