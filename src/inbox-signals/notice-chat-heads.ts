import { readClockWords } from "./mail-clock-words.js";
import { addDays, readDateWords } from "./mail-date-words.js";
import { plainTimeText } from "./mail-times.js";
import { countsFromToday } from "./notice-source.js";

/** One line that says who sent a chat message and when; never a time of anything else. */
export interface ChatHead {
  line: number;
  /** `YYYY-MM-DD`; null when nothing tells the day, as of a clock later than it is now. */
  day: string | null;
  /** `HH:mm`, on a 24 hour clock. */
  clock: string;
}

export interface ChatText {
  /** The same lines, with the head lines left empty. */
  text: string;
  heads: ChatHead[];
  /** The day "明天" counts from; "unclear" when messages of different or unknown days use such words. */
  sentOn: string | "unclear";
}

interface Found extends ChatHead {
  /** The line names a day that is over, so no appointment can be meant. */
  sure: boolean;
}

const PART = "(凌晨|早上|早晨|上午|中午|下午|傍晚|晚上)";
const CLOCK = `${PART}?\\s*([01]?\\d|2[0-3])\\s*:\\s*([0-5]\\d)(?::[0-5]\\d)?(?:\\s*([ap])\\.?m\\b\\.?)?`;
const WEEKDAY = "(?:星期|周)[一二三四五六日天]";
const DATE = "(?:\\d{4}\\s*[年/.-]\\s*)?\\d{1,2}\\s*[月/.-]\\s*\\d{1,2}\\s*日?";
const DAY = `(昨天|前天|今天|yesterday|${WEEKDAY}|${DATE})(?:\\s*\\(?${WEEKDAY}\\)?)?`;

const NAME_CLOCK = new RegExp(`^(.{1,40}?)[ \\t]+(?:${DAY})?[ \\t]*${CLOCK}$`, "iu");
/** QQ and merged records put the stamp first. */
const STAMP_NAME = new RegExp(`^${DAY}[ \\t]+${CLOCK}[ \\t]+(.{1,40})$`, "iu");
/** "昨天 21:15" on a line of its own separates messages, or stands below the name. */
const STAMP = new RegExp(`^${DAY}[ \\t]*${CLOCK}$`, "iu");
/** "—— 2026-12-24 ——" in records sent by mail, or a day alone above the messages of that day. */
const DAY_LINE = new RegExp(`^[-–—=\\s]*${DAY}[-–—=\\s]*$`, "iu");
/** "李婷 昨天 18:32：明天下午3点面试": the day those words count from cannot be told for sure. */
const INLINE = new RegExp(`^(.{1,40}?)[ \\t]+${DAY}[ \\t]*${CLOCK}[ \\t]*[:,，]?[ \\t]*(\\S.*)$`, "iu");

/** Words of a line that arranges something; a name has none of them. */
const NOT_A_NAME = new RegExp([
  "[面试点:,，。!！?？;；()（）【】<>/]|时间|地点|会议|笔试|测评|截止|开始|结束|签到|入场|集合|报到|安排|场|组|轮",
  "请|定在|定于|约在|改到|改为|改成|调整|提前|推迟|最晚|原定|备选|可选|或|方案|选项|时段|前台|线上|线下|教室|候考|检录",
  `今天|今晚|昨天|前天|后天|明[天早晚]|[本下上]周|${WEEKDAY}|礼拜|上午|中午|下午|晚上|早上|凌晨|\\d\\s*[月日号]`,
  "\\b(?:time|date|interview|test|meeting|deadline|start|end|at|on|from|to|by|due|mon|tue|wed|thu|fri|sat|sun|tomorrow|today|yesterday|zoom|teams)\\b",
  "\\b(?:plan|option|slot|round|call|onsite|session|morning|afternoon|evening|noon|beijing|london|new york|[a-z]{1,2}st|gmt|utc)\\b",
].join("|"), "iu");
const APPOINTMENT = /面试|笔试|测评|[一二三四终初复]面|安排|\b(?:interview|test|assessment)\b/iu;
/** "【管理员】李婷(123456)": what QQ and mail programs put beside a name. */
const BESIDE_NAME = /^【[^】]{1,12}】|[(<][^()<>]{1,40}[)>]$/gu;

/** Finds the sender-and-time lines of copied chat messages. `now`: `YYYY-MM-DDTHH:mm` on this computer. */
export function chatText(text: string, now: string): ChatText {
  const today = now.slice(0, 10);
  const lines = text.split("\n");
  const plain = lines.map((line) => line.normalize("NFKC").trim());
  const next = (line: number): number => plain.findIndex((item, index) => index > line && item !== "");
  let found: Found[] = [];
  const dayLines: number[] = [];
  let day: string | undefined;
  plain.forEach((value, line) => {
    const alone = DAY_LINE.exec(value);
    if (alone && !/^(?:星期|周)/u.test(alone[1]!)) {
      day = dayOf(alone[1]!, today) ?? undefined;
      if (day && day <= today) dayLines.push(line);
      return;
    }
    const head = headOf(value, plain.slice(0, line).filter(Boolean).at(-1), now, day);
    if (head && next(line) >= 0) found.push({ line, ...head });
  });
  // "张伟 10:00" right above "李娜 11:00" is a list of who comes when; so is a name below "面试安排".
  const at = new Set(found.map((head) => head.line));
  const above = plain.slice(0, found[0]?.line ?? 0).filter((_, line) => !dayLines.includes(line)).join("\n");
  const listed = APPOINTMENT.test(above) || readDateWords(above, today).length > 0 || readClockWords(above).length > 0;
  found = found.filter((head) => head.sure || !listed && !at.has(next(head.line)) &&
    !found.some((other) => next(other.line) === head.line));
  const blank = new Set(found.length ? [...found.map((head) => head.line), ...dayLines] : []);
  const kept = lines.map((raw, line) => blank.has(line) ? "" : raw);
  return {
    text: blank.size ? kept.join("\n") : text, heads: found.map(({ line, day: on, clock }) => ({ line, day: on, clock })),
    sentOn: sentOn(kept, found, now, plain),
  };
}

function sentOn(kept: readonly string[], heads: readonly Found[], now: string, plain: readonly string[]): string {
  const today = now.slice(0, 10);
  const counts = (value: string): boolean => countsFromToday(plainTimeText(value), today);
  if (plain.some((value) => {
    const inline = INLINE.exec(value);
    return inline && isName(inline[1]!) && stampOf(inline.slice(2), now)?.sure && counts(inline[7]!);
  })) return "unclear";
  // What stands above the first head is the rest of a message of an unknown day.
  const parts = [{ line: -1, day: heads.length ? null : today }, ...heads];
  const days = new Set(parts.filter((head, index) =>
    counts(kept.slice(head.line + 1, parts[index + 1]?.line ?? kept.length).join("\n"))).map((head) => head.day));
  return days.size > 1 || days.has(null) ? "unclear" : [...days][0] ?? today;
}

/** `above`: the line before this one that is not empty; `day`: the day a line of its own gave. */
function headOf(value: string, above: string | undefined, now: string, day: string | undefined): Omit<Found, "line"> | null {
  const stamp = STAMP.exec(value);
  if (stamp) {
    const own = stampOf(stamp.slice(1), now);
    const alone = /^[昨前]天/u.test(value) || above === undefined || isName(above);
    return own?.sure && alone ? own : null;
  }
  const first = STAMP_NAME.exec(value);
  if (first) {
    const own = stampOf(first.slice(1), now);
    return own?.sure && isName(first[6]!) ? own : null;
  }
  const named = NAME_CLOCK.exec(value);
  if (!named) return null;
  const own = stampOf(named.slice(2), now, day);
  // "张工(技术面) 14:00" is no sender.
  return own && isName(named[1]!) && (own.sure || !/[()【]/u.test(named[1]!)) ? own : null;
}

const isName = (value: string): boolean => {
  const name = value.replace(BESIDE_NAME, "").trim();
  return name.length > 0 && name.length <= 24 && /\p{L}/u.test(name) && !NOT_A_NAME.test(name);
};

/** When a message was sent; null when that would be in the future, for nothing arrives from there. */
function stampOf([day, part, hour, minute, half]: (string | undefined)[], now: string, dayAbove?: string): Omit<Found, "line"> | null {
  const today = now.slice(0, 10);
  const clock = clockOf(part, half, hour!, minute!);
  const later = Date.parse(`${today}T${clock}Z`) > Date.parse(`${now}Z`) + CLOCKS_DIFFER_MS;
  if (!day || day === "今天") {
    if (dayAbove) return dayAbove <= today ? { day: dayAbove, clock, sure: false } : null;
    // Chats show the clock alone for today, so this one was copied on another day.
    return later && day ? null : { day: later ? null : today, clock, sure: false };
  }
  const on = dayOf(day, today);
  if (/^(?:星期|周)/u.test(day)) return { day: on, clock, sure: false };
  return !on || on > today || on === today && later ? null : { day: on, clock, sure: true };
}
const CLOCKS_DIFFER_MS = 5 * 60_000;

/** Null for no real day, and for the weekday of today: that can be today or a week ago. */
function dayOf(value: string, today: string): string | null {
  if (value === "今天") return today;
  if (value === "昨天" || /^yesterday$/iu.test(value)) return addDays(today, -1);
  if (value === "前天") return addDays(today, -2);
  if (/^(?:星期|周)/u.test(value)) {
    const wanted = "日一二三四五六天".indexOf(value.at(-1)!) % 7;
    const back = (new Date(`${today}T00:00:00Z`).getUTCDay() - wanted + 7) % 7;
    return back ? addDays(today, -back) : null;
  }
  const [date, month, year] = value.match(/\d+/gu)!.reverse();
  const real = (of: string): string[] => {
    const text = `${of}-${month!.padStart(2, "0")}-${date!.padStart(2, "0")}`;
    return new Date(`${text}T00:00:00Z`).toJSON()?.startsWith(text) ? [text] : [];
  };
  if (year) return real(year)[0] ?? null;
  // Without a year it is the last such day, unless the next one is near: then it may be an appointment.
  const all = [-1, 0, 1].flatMap((years) => real(String(Number(today.slice(0, 4)) + years)));
  return all.find((item) => item > today && item <= addDays(today, 90)) ?? all.filter((item) => item <= today).at(-1) ?? null;
}

function clockOf(part: string | undefined, half: string | undefined, hour: string, minute: string): string {
  let value = Number(hour);
  if ((/下午|傍晚|晚上/u.test(part ?? "") || /p/iu.test(half ?? "")) && value < 12) value += 12;
  if (part === "中午" && value < 11) value += 12;
  if (value === 12 && (part === "凌晨" || /a/iu.test(half ?? ""))) value = 0;
  return `${String(value).padStart(2, "0")}:${minute}`;
}
