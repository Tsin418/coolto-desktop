import { movesOther } from "./notice-settled.js";

const CHINESE = /(推迟|延后|顺延|延期|推后|后延|后移|提前)(?:了)?\s*(半|[一二两三四五六七八九十]|\d{1,3})\s*个?(半)?\s*(分钟|小时|钟头|天|日|周|星期)/gu;
const ENGLISH = /\b(pushed back|pushed|postponed|delayed|moved back|moved later|brought forward|moved up|moved earlier|moved forward)\b[^.\n]{0,30}?\bby\s+(half an|an?|one|two|three|\d{1,3})\s+(hour|minute|day|week)s?\b/giu;
/** "请提前30分钟到场" and "提前1天通知" move nothing. */
const NOT_A_MOVE = /^\s*(?:左右)?\s*(?:即|就|才)?(?:可以?|能|方可)?\s*(?:到|入场|进|登录|签到|调试|上线|候场|准备|通知|告知|提醒|电话|致电|短信|发送|回复|确认|联系|预约|测试|检查|打开|开放|开启|下载|安装|结束|公布|发布|出结果|交卷|需?重新|以上|以内|之内)/u;
/** "推迟20分钟左右", "推迟半小时到一小时": no time comes out of these. */
const ROUGHLY = /^\s*(?:左右|上下|多(?!谢)|(?:到|至|-|~|—|或)\s*(?:半|[一二两三四五六七八九十]|\d{1,3})\s*个?半?\s*(?:分钟|小时|钟头|天|日|周|星期)|or (?:so|more|two))/iu;
const IF = /如|若|\b(?:if|should|unless)\b/iu;
const ASKED = /(?:请|建议|务必|需要?|应当?)[^，。,]{0,8}$/u;
const AMOUNTS: Record<string, number> = { 半: 0.5, "half an": 0.5, a: 1, an: 1, one: 1, two: 2, three: 3, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
const UNITS: Record<string, number> = { 分钟: 1, minute: 1, 小时: 60, 钟头: 60, hour: 60, 天: 1440, 日: 1440, day: 1440, 周: 10_080, 星期: 10_080, week: 10_080 };

/** The words of a notice that only say by how much, and the minutes; "unclear" for two of them. */
export function noticeShifts(text: string): { index: number; words: string; minutes: number }[] {
  const found: { index: number; words: string; minutes: number }[] = [];
  /** Whether the clause in front is about something else than the interview, or only says what if. */
  const skipped = (index: number): boolean => {
    const clause = text.slice(0, index).split(/[，,。；;！!？?\n]|\.(?=\s)/u).at(-1)!;
    return movesOther(clause) || IF.test(clause);
  };
  const add = (index: number, words: string, earlier: boolean, amount: string, half: boolean, unit: string): void => {
    const count = (AMOUNTS[amount.toLowerCase()] ?? Number(amount)) + (half ? 0.5 : 0);
    const minutes = Math.round(count * UNITS[unit.toLowerCase()]!) * (earlier ? -1 : 1);
    if (minutes) found.push({ index, words, minutes });
  };
  for (const match of text.matchAll(CHINESE)) {
    const after = text.slice(match.index + match[0].length);
    if (skipped(match.index) || NOT_A_MOVE.test(after) ||
        match[1] === "提前" && ASKED.test(text.slice(Math.max(0, match.index - 12), match.index))) continue;
    if (ROUGHLY.test(after)) found.push({ index: match.index, words: match[0], minutes: Number.NaN });
    else add(match.index, match[0], match[1] === "提前", match[2]!, match[3] !== undefined, match[4]!);
  }
  for (const match of text.matchAll(ENGLISH)) {
    if (skipped(match.index)) continue;
    // "Moved forward" is earlier to some and later to others.
    const unclear = /moved forward/iu.test(match[1]!) || ROUGHLY.test(text.slice(match.index + match[0].length));
    if (unclear) found.push({ index: match.index, words: match[0], minutes: Number.NaN });
    else add(match.index, match[0], /forward|up|earlier/iu.test(match[1]!), match[2]!, false, match[3]!);
  }
  return found;
}

export function noticeShift(text: string): number | null | "unclear" {
  const values = new Set(noticeShifts(text).map((item) => item.minutes));
  if (values.size === 0) return null;
  const [first] = values;
  return values.size > 1 || Number.isNaN(first) ? "unclear" : first!;
}
