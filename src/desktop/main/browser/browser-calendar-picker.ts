import { isoDate, monthOfCell, parseNamedDate, parsePageDate, sameDate, showsDate, type PageDate } from "../../../browser/page-date.js";
import {
  buildCloseCalendarScript, buildOpenCalendarScript, buildPressCalendarScript,
  type CalendarCell, type CalendarView,
} from "./browser-calendar-scripts.js";
import type { ListPickerHost, PickedOption } from "./browser-list-picker.js";

const MAX_STEPS = 80;

export type CalendarOutcome =
  /** The page has no calendar of its own here; write `text`. */
  | { kind: "text"; text: string }
  | { kind: "picked"; picked: PickedOption };

/** Picks a date in the calendar a page draws itself: most of them ignore text that was only typed. */
export async function pickCalendarDate(
  host: ListPickerHost, fillId: string, value: string, date: PageDate,
): Promise<CalendarOutcome> {
  const opened = await host.run<CalendarView>(buildOpenCalendarScript(fillId, value));
  if (!opened?.ok) throw new Error(opened?.reason ?? "calendar_failed");
  if (opened.native) return { kind: "text", text: nativeText(opened.native, value, date) };
  if (!opened.open) {
    await host.run(buildCloseCalendarScript(false)).catch(() => undefined);
    return { kind: "text", text: value };
  }
  let done = false;
  let waiting = false;
  try {
    let current = opened;
    for (let step = 0; step < MAX_STEPS && !done; step += 1) {
      const move = nextMove(current, date);
      if (!move) break;
      await host.check(move.id);
      const next = await host.run<CalendarView>(buildPressCalendarScript(move.id, move.text));
      done = move.last;
      if (!next?.ok) break;
      current = next;
    }
    waiting = done && current.open && current.isRange === true && !showsDate(current.shown, date);
  } finally {
    const closed = await host.run<CalendarView>(buildCloseCalendarScript(!done, waiting)).catch(() => null);
    if (waiting && closed?.ok) {
      return { kind: "picked", picked: {
        label: opened.label, before: opened.before, shown: isoDate(date), problem: "", waiting: true,
      } };
    }
    if (done && closed?.ok && showsDate(closed.shown, date)) {
      return { kind: "picked", picked: {
        label: opened.label, before: opened.before, shown: closed.shown, problem: closed.problem,
      } };
    }
  }
  throw new Error(`date_not_selected：没能在该字段的日历里选中 ${isoDate(date)}` +
    (date.day === undefined ? "。如果日历要求具体到日，请先问用户是哪一天，不要自己补" : "") + "；请用户在网页上自己选择");
}

function nativeText(type: string, value: string, date: PageDate): string {
  if (type === "month") return isoDate({ year: date.year, month: date.month });
  if (type !== "date") return value;
  if (date.day === undefined) throw new Error("date_needs_day：该字段要具体到日，请先问用户是哪一天，不要自己补");
  return isoDate(date);
}

/** Exported for tests: which cell or arrow brings the panel closer to the date. */
export function nextMove(view: CalendarView, date: PageDate): { id: string; text: string | null; last: boolean } | null {
  const cells = view.cells.filter((cell) => !cell.outside);
  const months = cells.filter((cell) => monthOfCell(cell.text) > 0);
  const head = headOf(view.heads);
  const pick = (cell: CalendarCell, last: boolean) => ({ id: cell.id, text: cell.text, last });
  if (months.length >= 10) {
    const wanted = { year: date.year, month: date.month };
    const exact = months.find((cell) => sameDate(dateOfCell(cell), wanted));
    if (exact) return pick(exact, date.day === undefined);
    if (head.year === date.year) {
      const cell = months.find((item) => monthOfCell(item.text) === date.month);
      return cell ? pick(cell, date.day === undefined) : null;
    }
    return head.year ? turn(view, date.year < head.year ? -1 : 1, true) : null;
  }
  const days = cells.filter((cell) => /^\d{1,2}$/u.test(cell.text));
  if (days.length < 25 || date.day === undefined) return null;
  const exact = view.cells.find((cell) => sameDate(dateOfCell(cell), date));
  if (exact) return pick(exact, true);
  if (!head.year || !head.month) return null;
  const distance = (date.year - head.year) * 12 + date.month - head.month;
  if (distance !== 0) return turn(view, distance < 0 ? -1 : 1, Math.abs(distance) >= 12);
  const start = days.findIndex((cell) => cell.text === "1" || cell.text === "01");
  const cell = days.slice(Math.max(0, start)).find((item) => Number(item.text) === date.day);
  return cell ? pick(cell, true) : null;
}

function dateOfCell(cell: CalendarCell): PageDate | null {
  const numeric = /\d{4}[-/.年]\d{1,2}(?:[-/.月]\d{1,2})?/u.exec(cell.named)?.[0];
  return (numeric ? parsePageDate(numeric) : null) ?? parseNamedDate(cell.named);
}

function headOf(heads: readonly string[]): { year: number; month: number } {
  const all = heads.join(" ");
  const named = parseNamedDate(all);
  const year = Number(/(?:19|20)\d{2}/u.exec(all)?.[0] ?? 0);
  const month = Number(/(?:^|\D)(\d{1,2})\s*月/u.exec(all)?.[1] ?? 0) || (named?.month ?? 0) ||
    heads.map((head) => monthOfCell(head)).find(Boolean) || 0;
  return { year, month };
}

const BACK = /prev|previous|left|上一|前一|back|[‹«<]/iu;
const FORWARD = /next|right|下一|后一|[›»>]/iu;
const YEAR = /year|super|double|d-arrow|年|[«»]|<<|>>/iu;

function turn(view: CalendarView, direction: -1 | 1, byYear: boolean): { id: string; text: null; last: false } | null {
  const buttons = view.turns.filter((item) => (direction < 0 ? BACK : FORWARD).test(item.name) &&
    !(direction < 0 ? FORWARD : BACK).test(item.name.replace(/icon-btn/gu, "")));
  if (!buttons.length) return null;
  const years = buttons.filter((item) => YEAR.test(item.name));
  const others = buttons.filter((item) => !YEAR.test(item.name));
  const outer = direction < 0 ? buttons[0]! : buttons.at(-1)!;
  const inner = direction < 0 ? buttons.at(-1)! : buttons[0]!;
  const button = byYear ? years[0] ?? (buttons.length > 1 ? outer : inner) : others[0] ?? inner;
  return { id: button.id, text: null, last: false };
}
