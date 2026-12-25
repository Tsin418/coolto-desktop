import { addDays, readDateWords } from "./mail-date-words.js";
import { plainTimeText } from "./mail-times.js";
import { countsFromToday } from "./notice-source.js";

/** One line that says who sent a chat message and when; never a time of anything else. */
export interface ChatHead {
  line: number;
  /** `YYYY-MM-DD`; today when the line gives a clock alone, which is how chats write today. */
  day: string;
  /** `HH:mm`, on a 24 hour clock. */
  clock: string;
}

export interface ChatText {
  /** The same lines, with the head lines left empty. */
  text: string;
  heads: ChatHead[];
  /** The day "明天" counts from; "unclear" when messages of different days use such words. */
  sentOn: string | "unclear";
}

const PART = "(?:凌晨|早上|早晨|上午|中午|下午|傍晚|晚上)";
const CLOCK = `(${PART})?\\s*([01]?\\d|2[0-3])\\s*:\\s*([0-5]\\d)`;
const WEEKDAY = "(?:星期|周)[一二三四五六日天]";
const FULL_DATE = "\\d{4}\\s*[年/.-]\\s*\\d{1,2}\\s*[月/.-]\\s*\\d{1,2}\\s*日?";
const DAY = `(?:昨天|前天|今天|${WEEKDAY}|(?:\\d{4}年)?\\d{1,2}月\\d{1,2}日|${FULL_DATE}|\\d{1,2}-\\d{1,2})`;

const NAME_DAY_CLOCK = new RegExp(`^(.{1,24}?)[ \\t]+(${DAY})?[ \\t]*${CLOCK}(:[0-5]\\d)?$`, "u");
/** QQ and merged records put the stamp first; only one with seconds is surely no appointment. */
const STAMP_NAME = new RegExp(`^(${FULL_DATE})[ \\t]+${CLOCK}:[0-5]\\d[ \\t]+(.{1,24})$`, "u");
/** "昨天 21:15" on a line of its own separates messages; nothing is arranged for yesterday. */
const PAST_STAMP = new RegExp(`^(昨天|前天)[ \\t]*${CLOCK}$`, "u");

/** Words of a line that arranges something; a name has none of them. */
const NOT_A_NAME = new RegExp([
  "[面试点:：,，。!！?？;；()（）【】<>/]|时间|地点|会议|笔试|测评|截止|开始|结束|签到|入场|集合|报到|安排|场|组|轮",
  "请|定在|定于|约在|改到|改为|改成|调整|提前|推迟|最晚|原定|备选|可选|或",
  `今天|今晚|昨天|前天|后天|明[天早晚]|[本下上]周|${WEEKDAY}|礼拜|上午|中午|下午|晚上|早上|凌晨|\\d\\s*[月日号]`,
  "\\b(?:time|date|interview|test|meeting|deadline|start|end|at|on|from|to|by|due|mon|tue|wed|thu|fri|sat|sun|tomorrow|today|zoom|teams)\\b",
].join("|"), "iu");
const PERSON = /HR|先生|女士|老师|经理|主管|@|猎头/iu;

/** Finds the sender-and-time lines of copied chat messages and empties them. */
export function chatText(text: string, today: string): ChatText {
  const lines = text.split("\n");
  const heads: ChatHead[] = [];
  lines.forEach((raw, line) => {
    const head = headOf(raw.normalize("NFKC").trim(), today);
    // A head is followed by its message.
    if (head && lines.slice(line + 1).some((item) => item.trim())) heads.push({ line, ...head });
  });
  const blanked = lines.map((raw, line) => heads.some((head) => head.line === line) ? "" : raw);
  const days = new Set<string>();
  [{ line: -1, day: today }, ...heads].forEach((head, index, all) => {
    const body = blanked.slice(head.line + 1, all[index + 1]?.line ?? blanked.length).join("\n");
    if (countsFromToday(plainTimeText(body), today)) days.add(head.day);
  });
  const sentOn = days.size > 1 ? "unclear" : [...days][0] ?? today;
  return { text: heads.length ? blanked.join("\n") : text, heads, sentOn };
}

function headOf(value: string, today: string): Omit<ChatHead, "line"> | null {
  const past = PAST_STAMP.exec(value);
  if (past) return { day: dayOf(past[1], today), clock: clockOf(past[2], past[3]!, past[4]!) };
  const stamp = STAMP_NAME.exec(value);
  if (stamp) {
    return NOT_A_NAME.test(stamp[5]!) ? null
      : { day: dayOf(stamp[1], today), clock: clockOf(stamp[2], stamp[3]!, stamp[4]!) };
  }
  const named = NAME_DAY_CLOCK.exec(value);
  if (!named) return null;
  const [, name, day, part, hour, minute, seconds] = named;
  if (NOT_A_NAME.test(name!) || !/\p{L}/u.test(name!)) return null;
  // A dated line without seconds could be a list of dates; then the name has to look like a person.
  if (day && /\d/u.test(day) && !seconds && !PERSON.test(name!)) return null;
  return { day: dayOf(day, today), clock: clockOf(part, hour!, minute!) };
}

/** Chat stamps look back: a weekday or a date without a year is the last such day. */
function dayOf(value: string | undefined, today: string): string {
  if (!value || value === "今天") return today;
  if (value === "昨天" || value === "前天") return addDays(today, value === "昨天" ? -1 : -2);
  if (/^(?:星期|周)/u.test(value)) {
    const wanted = "日一二三四五六天".indexOf(value.at(-1)!) % 7;
    const back = (new Date(`${today}T00:00:00Z`).getUTCDay() - wanted + 7) % 7;
    return addDays(today, -(back || 7));
  }
  return readDateWords(value, addDays(today, -300)).flatMap((item) => item.days)
    .filter((day) => day <= today).at(-1) ?? today;
}

function clockOf(part: string | undefined, hour: string, minute: string): string {
  let value = Number(hour);
  if (/下午|傍晚|晚上/u.test(part ?? "") && value < 12) value += 12;
  if (part === "中午" && value < 11) value += 12;
  return `${String(value).padStart(2, "0")}:${minute}`;
}
