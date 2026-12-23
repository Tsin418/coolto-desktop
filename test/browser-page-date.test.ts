import assert from "node:assert/strict";
import test from "node:test";

import { isoDate, monthOfCell, parsePageDate, showsDate } from "../src/browser/page-date.js";
import { nextMove, pickCalendarDate } from "../src/desktop/main/browser/browser-calendar-picker.js";
import type { CalendarView } from "../src/desktop/main/browser/browser-calendar-scripts.js";

test("a date is read only when it can mean one day", () => {
  assert.deepEqual(parsePageDate("2027-02-15"), { year: 2027, month: 2, day: 15 });
  assert.deepEqual(parsePageDate("2020年9月"), { year: 2020, month: 9 });
  assert.deepEqual(parsePageDate("09/2020"), { year: 2020, month: 9 });
  assert.deepEqual(parsePageDate("Feb 15, 2027"), { year: 2027, month: 2, day: 15 });
  assert.deepEqual(parsePageDate("25/12/2026"), { year: 2026, month: 12, day: 25 });
  for (const text of ["03/04/2026", "2027-02-30", "2020", "138 0013 8000", "3.8", "present", ""]) {
    assert.equal(parsePageDate(text), null, text);
  }
});

test("a field shows a date in any order, but not another month or day", () => {
  const date = { year: 2027, month: 2, day: 15 };
  for (const text of ["2027-02-15", "15/02/2027", "2/15/2027", "Feb 15, 2027", "2027年2月15日"]) {
    assert.equal(showsDate(text, date), true, text);
  }
  for (const text of ["2027-02-16", "2027-03-15", "", "Select a date"]) assert.equal(showsDate(text, date), false, text);
  assert.equal(isoDate({ year: 2020, month: 9 }), "2020-09");
  assert.deepEqual(["9月", "九月", "十二月", "Sep", "September", "15", "周一"].map(monthOfCell), [9, 9, 12, 9, 9, 0, 0]);
});

const view = (change: Partial<CalendarView>): CalendarView => ({
  ok: true, native: "", open: true, heads: [], cells: [], turns: [], label: "", before: "", shown: "", problem: "", ...change,
});
const days = (count: number, lead: number[] = []) => [...lead, ...Array.from({ length: count }, (_, at) => at + 1)]
  .map((day, at) => ({ id: `d${at}`, text: String(day), named: "", outside: false }));
const turns = [
  { id: "py", name: "Previous year" }, { id: "pm", name: "Previous month" },
  { id: "nm", name: "Next month" }, { id: "ny", name: "Next year" },
];

test("the calendar is turned by years and months until the day is on show", () => {
  const date = { year: 2027, month: 2, day: 15 };
  assert.equal(nextMove(view({ heads: ["2025年", "12月"], cells: days(31), turns }), date)?.id, "ny");
  assert.equal(nextMove(view({ heads: ["2027年", "1月"], cells: days(31), turns }), date)?.id, "nm");
  assert.equal(nextMove(view({ heads: ["March 2027"], cells: days(31), turns }), date)?.id, "pm");
  // Days of the month before stand in front of the first and never count.
  const shown = nextMove(view({ heads: ["2027年", "2月"], cells: days(28, [31]), turns }), date);
  assert.deepEqual(shown, { id: "d15", text: "15", last: true });
});

test("a missing day is never made up", () => {
  assert.equal(nextMove(view({ heads: ["2020年", "9月"], cells: days(30), turns }), { year: 2020, month: 9 }), null);
  const months = Array.from({ length: 12 }, (_, at) => ({ id: `m${at + 1}`, text: `${at + 1}月`, named: "", outside: false }));
  assert.deepEqual(nextMove(view({ heads: ["2020年"], cells: months, turns }), { year: 2020, month: 9 }),
    { id: "m9", text: "9月", last: true });
});

test("the start of a range waits for its end and says so instead of failing", async () => {
  const months = [2021, 2022].flatMap((year) => Array.from({ length: 12 }, (_, at) => (
    { id: `${year}-${at + 1}`, text: `${at + 1}月`, named: "", outside: false })));
  const pressed: string[] = [];
  let closing = "";
  const outcome = await pickCalendarDate({
    check: async (id) => { pressed.push(id); },
    run: async <T>(script: string): Promise<T> => {
      if (script.includes("delete window[STATE]")) closing = script;
      return view({ heads: ["2021 年", "2022 年"], cells: months, isRange: true, shown: "" }) as T;
    },
  }, "f", "2021-09", { year: 2021, month: 9 });
  assert.deepEqual(pressed, ["2021-9"]);
  assert.equal(outcome.kind === "picked" && outcome.picked.waiting, true);
  assert.match(closing, /if \(true\) return/u, "the calendar stays open for the end");
});
