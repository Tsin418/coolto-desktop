/** Clock times in a mail: 下午3点半, 15:00-16:00, 3pm, 9-10:30am. */
export interface MailClockWords {
  index: number;
  /** End of the words, a range included. */
  end: number;
  /** Minutes after midnight, 1440 for 24:00; two when nothing says morning or afternoon. */
  minutes: number[];
  /** Length of a written range such as 14:00-15:00. */
  duration: number | null;
}
interface Clock { index: number; end: number; hour: number; minute: number; half: string }

const MARK = "凌晨|清晨|早上|早晨|上午|中午|午间|下午|午后|傍晚|晚上|今晚|明晚|今早|明早|晚|早";
const CLOCKS = new RegExp(
  `(${MARK})?\\s*(?<![\\d+]|\\d[.:/])(\\d{1,2})(?:` +
  "\\s*:\\s*(\\d{2})(?::\\d{2})?(?![\\d:])(?:\\s*([ap])\\.?\\s?m\\b\\.?)?" +
  "|\\s*[点时](?![间长候区刻])(?:\\s*(半|[一1三3]刻|\\d{1,2}(?!\\d)))?(?:\\s*分(?!钟))?" +
  "|(?:\\.(\\d{2}))?\\s*([ap])\\.?\\s?m\\b\\.?)|\\b(noon|midday)\\b", "giu",
);
/** "9-10:30am": a start that is only a number. */
const BARE_START = /(?<![\d+]|\d[.:/-])(\d{1,2})(?=\s*(?:[-–—~]|to)\s*\d{1,2}(?:[:.]\d{2})?\s*[ap]\.?\s?m\b)/giu;
const RANGE = /^\s*(?:[-–—~至到]+|to|until)\s*$/iu;

export function readClockWords(text: string): MailClockWords[] {
  const clocks: Clock[] = [];
  for (const match of text.matchAll(CLOCKS)) {
    const minute = match[3] ?? match[6] ?? quarter(match[5]);
    clocks.push(match[8]
      ? { index: match.index, end: match.index + match[0].length, hour: 12, minute: 0, half: "pm" }
      : { index: match.index + (/^\s*/u.exec(match[0])?.[0].length ?? 0), end: match.index + match[0].length,
        hour: Number(match[2]), minute: Number(minute ?? 0),
        half: match[1] ?? (match[4] ?? match[7] ? `${(match[4] ?? match[7])!.toLowerCase()}m` : "") });
  }
  for (const match of text.matchAll(BARE_START)) {
    if (clocks.some((item) => match.index < item.end && match.index + match[0].length > item.index)) continue;
    clocks.push({ index: match.index, end: match.index + match[0].length, hour: Number(match[1]), minute: 0, half: "" });
  }
  const valid = clocks.filter((item) => item.hour <= 24 && item.minute <= 59)
    .sort((left, right) => left.index - right.index);
  const result: MailClockWords[] = [];
  for (let index = 0; index < valid.length; index += 1) {
    const start = valid[index]!;
    const next = valid[index + 1];
    if (!next || !RANGE.test(text.slice(start.end, next.index))) {
      result.push({ index: start.index, end: start.end, minutes: minutesOf(start), duration: null });
      continue;
    }
    index += 1;
    const ends = minutesOf(next.half || !start.half ? next : { ...next, half: start.half });
    const starts = start.half || !next.half ? minutesOf(start) : startBefore(start, next.half, ends[0]!);
    const lengths = new Set(starts.flatMap((from) => ends.map((to) => to - from)).filter((value) => value > 0 && value <= 720));
    result.push({
      index: start.index, end: next.end, minutes: starts,
      duration: lengths.size > 0 ? Math.min(...lengths) : null,
    });
  }
  return result;
}

/** 9-10:30am starts in the morning, 11-1pm too: the half of the end counts when it keeps the order. */
function startBefore(start: Clock, half: string, end: number): number[] {
  const same = minutesOf({ ...start, half });
  return same[0]! < end ? same : minutesOf({ ...start, half: half === "pm" ? "am" : "pm" });
}

function minutesOf({ hour, minute, half }: Clock): number[] {
  const at = (value: number): number[] => [value * 60 + minute];
  if (hour > 12 || hour === 0) return at(hour);
  if (/^(?:pm|下午|午后|傍晚)$/u.test(half) || half === "晚上" || /晚$/u.test(half)) {
    return at(hour === 12 ? half === "pm" || !/晚/u.test(half) ? 12 : 24 : hour + 12);
  }
  if (/^(?:中午|午间)$/u.test(half)) return at(hour < 11 ? hour + 12 : hour);
  if (half) return at(hour === 12 && /^(?:am|凌晨)$/u.test(half) ? 0 : hour);
  return hour < 8 ? [hour * 60 + minute, (hour + 12) * 60 + minute] : at(hour);
}

function quarter(value: string | undefined): string | undefined {
  if (value === "半") return "30";
  if (value?.endsWith("刻")) return /[一1]/u.test(value) ? "15" : "45";
  return value;
}
