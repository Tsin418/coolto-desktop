import { addDays } from "./mail-date-words.js";

/** "请在收到后48小时内完成测评": a deadline counted from the day the message arrived. */
export interface DueIn { index: number; words: string; sentence: string; minutes: number }

const NUMBER = "(\\d{1,3}|[一二两三四五六七八九十]{1,3})";
const UNIT = "(小时|天|日|周|hours?|days?|weeks?)";
const PATTERNS = [
  new RegExp(`${NUMBER}\\s*个?\\s*${UNIT}\\s*(?:之内|以内|内)`, "giu"),
  new RegExp(`有效期\\s*(?:为|是|[:：])?\\s*${NUMBER}\\s*个?\\s*${UNIT}`, "giu"),
  new RegExp(`\\bwithin\\s+(?:the next\\s+)?${NUMBER}\\s+${UNIT}`, "giu"),
];
const HOURS: Record<string, number> = { 小时: 1, hour: 1, 天: 24, 日: 24, day: 24, 周: 168, week: 168 };
/** Something the applicant does; "3天内会有结果" asks for nothing. */
const TO_DO = /完成|作答|答题|提交|回复|确认|登录|参加|测评|笔试|有效|\b(?:complete|submit|reply|respond|confirm|finish|take|expires?)\b/iu;
/** What the employer promises to do is no task of the applicant. */
const THEIRS = /(?:我们|我司|本公司|公司|HR)[^，,]{0,6}(?:将|会|尽快)|将(?:在|于)|会在|会于|\bwe(?:'ll| will)\b/iu;
/** Working days, "before the interview" and "once you open it" cannot be counted from the receipt. */
const UNCOUNTABLE = /工作日|\b(?:business|working) days?\b|(?:开始|开考|打开|进入|点击|登录)[^，,]{0,6}后|限时|时长|(?:作答|答题|考试)时间|\b(?:once|after) you (?:start|open)|(?:面试|笔试|考试|开始|结束|通过|入职)(?:时间)?[前后]/iu;

/** The one such span a notice names; "unclear" when it cannot be counted or there are several. */
export function dueIn(body: string): DueIn | "unclear" | null {
  if (/(?:\d|[一二两三四五六七八九十])\s*个?\s*(?:工作日|business days?|working days?)/iu.test(body)) return "unclear";
  const found: DueIn[] = [];
  for (const match of body.matchAll(/[^。！？!?；;\n]+/gu)) {
    const sentence = match[0];
    if (!TO_DO.test(sentence) || THEIRS.test(sentence)) continue;
    for (const pattern of PATTERNS) {
      for (const span of sentence.matchAll(pattern)) {
        if (UNCOUNTABLE.test(sentence)) return "unclear";
        const hours = HOURS[span[2]!.toLowerCase().replace(/s$/u, "")]!;
        found.push({ index: match.index + span.index, words: span[0], sentence: sentence.trim(), minutes: numberOf(span[1]!) * hours * 60 });
      }
    }
  }
  if (new Set(found.map((item) => item.minutes)).size > 1) return "unclear";
  return found[0] ?? null;
}

/** `from`: `YYYY-MM-DDTHH:mm` on the clock of this computer. */
export function dueAfter(from: string, minutes: number): string {
  const total = Number(from.slice(11, 13)) * 60 + Number(from.slice(14, 16)) + minutes;
  const clock = total % 1440;
  return `${addDays(from.slice(0, 10), Math.floor(total / 1440))}T` +
    `${String(Math.floor(clock / 60)).padStart(2, "0")}:${String(clock % 60).padStart(2, "0")}`;
}

function numberOf(value: string): number {
  if (/\d/u.test(value)) return Number(value);
  const digit = (item: string): number => item === "两" ? 2 : "零一二三四五六七八九".indexOf(item);
  const ten = value.indexOf("十");
  if (ten < 0) return digit(value);
  return (ten === 0 ? 1 : digit(value[0]!)) * 10 + (value[ten + 1] ? digit(value[ten + 1]!) : 0);
}
