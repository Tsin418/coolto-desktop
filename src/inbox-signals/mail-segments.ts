import { addDays, readDateWords } from "./mail-date-words.js";

/** The header lines mail programs show above a mail, by the field they name. */
const FIELDS: readonly [MailField, RegExp][] = [
  ["from", /^(?:from|发件人|寄件者|寄件人)\s*[:：]/iu],
  ["to", /^(?:to|收件人|收件者)\s*[:：]/iu],
  ["subject", /^(?:subject|主\s*题|主旨|标\s*题)\s*[:：]/iu],
  ["date", /^(?:date|sent|发送时间|发件时间|传送时间|傳送時間|寄件日期|[时時]\s*间|時\s*間|日\s*期)\s*[:：]/iu],
];
type MailField = "from" | "to" | "subject" | "date";
/** Words that also head the line of an appointment in the body of an invitation. */
const APPOINTMENT_LABEL = /^(?:[时時]\s*[间間]|日\s*期)\s*[:：]/u;
/** Header lines stand together; a long list of receivers can come in between. */
const NEAR = 8;
/** Copied out of a mail site: a line with only `Name <address>`, then when and to whom. */
const SENDER_LINE = /^[^<>:：@]{0,80}<[^<>\s@]+@[^<>\s@]+>$/u;
const SITE_DATE = /^.{0,24}\d.{0,40}$/u;
const SITE_RECEIVER = /^(?:to me\b|to .{1,60}|发送至\s*我|发给\s*我|收件人\b.*|致\s*我)$/iu;
/** The line a reply puts above the mail it answers; it can wrap once. */
const REPLY_LINE = /^(?:On\s.{6,160}\swrote:|(?:在|于).{6,120}(?:写道|撰写|寫道)\s*[:：]|.{0,80}(?:于|在)\s?.{0,4}\d{4}.{4,60}写道\s*[:：])$/iu;
const SENDER_LOCAL = /sender's time (\d{4}-\d{2}-\d{2})|发件人当地 (\d{4}-\d{2}-\d{2})/u;

/** One mail of a text; a reply or a forwarded mail holds several, the newest first. */
export interface MailSegment {
  start: number;
  end: number;
  /** The day it was sent, `YYYY-MM-DD`; the day of today when it does not say. */
  sent: string;
  /** Where its own words begin, after the header lines. */
  bodyStart: number;
}
interface Line { text: string; start: number }

/** Splits a text at the header blocks and reply lines in it. */
export function mailSegments(text: string, today: string): MailSegment[] {
  const lines = linesOf(text);
  const starts: { start: number; sent: string | null; bodyStart: number }[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const reply = replyLine(lines, index);
    const block = reply ? null : headerBlock(lines, index);
    if (!reply && !block) continue;
    const next = index + (block?.length ?? 1);
    starts.push({
      start: lines[index]!.start, sent: sentDay(reply ?? block!.date, today), bodyStart: lines[next]?.start ?? text.length,
    });
    index = next - 1;
  }
  const first = starts[0];
  const segments = !first || text.slice(0, first.start).trim() ? [{ start: 0, sent: null, bodyStart: 0 }, ...starts] : starts;
  return segments.map((item, index) => ({ ...item, end: segments[index + 1]?.start ?? text.length, sent: item.sent ?? today }));
}

/** Whether a text shows the header of a mail: who sent it, and its subject or date. */
export function hasMailHeader(text: string): boolean {
  const lines = linesOf(text);
  return lines.some((_, index) => headerBlock(lines, index) !== null);
}

/**
 * Whether a place in one segment is on the lines that say when and by whom it was sent. Those are not
 * a time the mail names; its subject line is.
 */
export function inMailStamp(text: string, bodyStart: number, index: number): boolean {
  const header = text.slice(0, bodyStart);
  if (index >= (/\n[\s>]*\n/u.exec(header)?.index ?? header.length)) return false;
  const from = header.lastIndexOf("\n", index) + 1;
  return fieldOf(linesOf(header.slice(from, from + 200))[0]!.text) !== "subject";
}

function linesOf(text: string): Line[] {
  let start = 0;
  return text.split("\n").map((line) => {
    const item = { text: line.slice(0, 200).replace(/^[\s>*|]+/u, "").replace(/\*/gu, "").trimEnd(), start };
    start += line.length + 1;
    return item;
  });
}

function headerBlock(lines: readonly Line[], from: number): { date: string; length: number } | null {
  const field = fieldOf(lines[from]!.text);
  if (!field) return siteHeader(lines, from);
  const seen = new Map([[field, lines[from]!.text]]);
  let last = from;
  let gap = false;
  for (let index = from + 1; index < lines.length && index - last <= NEAR; index += 1) {
    // Below a blank line, "时间：" is when to come, not when the mail was sent.
    gap ||= !lines[index]!.text;
    const next = gap && APPOINTMENT_LABEL.test(lines[index]!.text) ? null : fieldOf(lines[index]!.text);
    if (!next || seen.has(next)) { if (next === "from") break; continue; }
    seen.set(next, lines[index]!.text);
    last = index;
  }
  return seen.has("from") && (seen.has("subject") || seen.has("date"))
    ? { date: seen.get("date") ?? "", length: last - from + 1 } : null;
}

function siteHeader(lines: readonly Line[], from: number): { date: string; length: number } | null {
  if (!SENDER_LINE.test(lines[from]!.text)) return null;
  const after = lines.slice(from + 1, from + 5);
  const date = after.find((line) => SITE_DATE.test(line.text) && readDateWords(line.text, "2000-01-01").length > 0);
  const receiver = after.findIndex((line) => SITE_RECEIVER.test(line.text));
  return date && receiver >= 0 ? { date: date.text, length: receiver + 2 } : null;
}

function replyLine(lines: readonly Line[], index: number): string | null {
  const line = lines[index]!.text;
  if (REPLY_LINE.test(line)) return line;
  const wrapped = `${line} ${lines[index + 1]?.text ?? ""}`;
  return /^(?:On\s|在|于)/iu.test(line) && line.length > 6 && REPLY_LINE.test(wrapped) ? wrapped : null;
}

function fieldOf(value: string): MailField | null {
  return FIELDS.find(([, pattern]) => pattern.test(value.slice(0, 60)))?.[0] ?? null;
}

/** A header without a year is about a mail that already arrived, so never a day to come. */
function sentDay(value: string, today: string): string | null {
  const local = SENDER_LOCAL.exec(value);
  if (local) return local[1] ?? local[2] ?? null;
  const words = readDateWords(value.normalize("NFKC"), addDays(today, -300)).find((item) => item.days.length > 0);
  if (!words) return null;
  const known = words.days.filter((item) => item <= addDays(today, 1));
  if (/\d{4}/u.test(value)) return known.at(-1) ?? words.days[0]!;
  return readDateWords(value.normalize("NFKC"), today).flatMap((item) => item.days)
    .find((item) => item <= addDays(today, 1)) ?? known.at(-1) ?? null;
}
