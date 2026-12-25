import { simplified } from "./simplified-text.js";

/** "一个半小时", "1小时30分钟", "半小时", "45分钟"; the later end of "40-60分钟" is no length. */
const LENGTH = "(?<!\\d\\s*(?:[-–—~～至到]|或)?\\s*|\\.)(?:(\\d{1,2}(?:\\.5)?|[一两二三])\\s*个?\\s*(半)?\\s*(?:小时|钟头)(?:\\s*(\\d{1,2})\\s*分钟?|(半))?" +
  "|(半)\\s*个?\\s*(?:小时|钟头)|(\\d{1,3})\\s*分钟)(?!\\s*(?:内|后|前|到|之|以))";
const LEAD = "(?:时长|历时|持续|用时|预计|大概|大约|约|全程|每[人场位]|(?<=面试|笔试|面谈|沟通)\\s*[（(])(?:约|大约|大概|为|是|需要?|在|[:：\\s])*";
const SAID = new RegExp(`(?:(${LEAD})${LENGTH}|${LENGTH}(?=\\s*(?:左右|上下)))`, "gu");
/** What such a length can be of; "从地铁站步行大约20分钟" is the way there. */
const TALK = /面试|笔试|测评|机考|面谈|[一二三四五终初复群]面|技术面|时长|历时|全程|整个|会议|沟通|聊|交流|用时|持续|考试|作答|答题|预留/u;
const OTHER = new RegExp("步行|走路|地铁|公交|路程|车|距|离|交通|等候|等待|稍等|排队|准备|自我介绍|PPT|演示|汇报|陈述|提问|休息|其中|" +
  "迟|延|晚到|提前|推后|之前|以前|登记|签到|昨天|上次|上回|上一|刚才|聊了|面了|测试设备|调试", "iu");

/** "a 45-minute interview", "each 30 minutes", "The call will last an hour". */
const LENGTH_EN = /(?<!\d\s?[-–~]\s?|\d[.:]|\bto )\b(?:(\d(?:\.5)?|an?|one|two|three)[\s-]*(?:hours?|hrs?)(?:\s*(?:and\s*)?(\d{1,2})[\s-]*min(?:ute)?s?)?|(\d{2,3})[\s-]*min(?:ute)?s?)\b/giu;
const TALK_EN = /\b(?:interview|call|chat|conversation|session|screen|meeting|discussion|assessment|test|each|lasts?|duration|length|takes?|long)\b/iu;
const OTHER_EN = /\b(?:early|earlier|before|prior|ahead|advance|late|later|within|ago|from now|after|break|lunch|notice|travel|walk|drive|arrive|reply|respond|every|past|remind\w*|presentation|questions?)\b/iu;
const NUMBERS_EN: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3 };

function englishLengths(text: string): number[] {
  // "Tuesday, March 16, 2027": the commas inside a date cut no sentence apart, the one behind it does.
  return text.replace(/\b(?:a )?half(?:[ -]an?)?[ -]hour\b/giu, "30 minutes").replace(/\b(?:an hour and a half|one and a half hours)\b/giu, "90 minutes")
    .replace(/\b((?:mon|tues|wednes|thurs|fri|satur|sun)day|(?:jan|feb|mar|apr|may|june?|july?|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2}(?:st|nd|rd|th)?),(?=\s+(?:\d{1,4}\b(?!\s*-?\s*(?:min|h))|(?:jan|feb|mar|apr|may|june?|july?|aug|sep|oct|nov|dec)[a-z]*\b|(?:at|from|between)\b))/giu, "$1")
    .split(/[,;!?\n]|\.(?=\s|$)/u).flatMap((clause) => !TALK_EN.test(clause) || OTHER_EN.test(clause) ? []
    : [...clause.matchAll(LENGTH_EN)].map(([, hours, rest, minutes]) => minutes ? Number(minutes)
      : (NUMBERS_EN[hours!.toLowerCase()] ?? Number(hours)) * 60 + Number(rest ?? 0)))
    .filter((value) => value >= 10 && value <= 600);
}

/** How many minutes the talk or the test takes, when the notice gives one length for it. */
export function noticeDuration(text: string): number | undefined {
  const clauses = simplified(text).split(/[，,。；;！!？?\n]/u);
  const found = clauses.flatMap((clause, index) => [...clause.matchAll(SAID)].flatMap((match) => {
    const rest = clause.replace(match[0], "").replace(/左右|上下|时间|[上中下]午|[\d\s:：()（）【】年月日号点]/gu, "");
    // "交通：地铁10号线，约20分钟": a length alone is of what stands before it.
    if (OTHER.test(rest) || (rest || /^(?:时长|全程|历时)/u.test(match[1] ?? "") ? !TALK.test(clause) : OTHER.test(clauses[index - 1] ?? ""))) return [];
    const [hours, half, minutes, halfAfter, halfAlone, only] = match[1] ? match.slice(2, 8) : match.slice(8, 14);
    const value = only ? Number(only) : halfAlone ? 30
      : ({ 一: 1, 两: 2, 二: 2, 三: 3 }[hours!] ?? Number(hours)) * 60 + (half || halfAfter ? 30 : Number(minutes ?? 0));
    return value >= 10 && value <= 600 ? [Math.round(value)] : [];
  }));
  found.push(...englishLengths(text));
  return new Set(found).size === 1 ? found[0] : undefined;
}
