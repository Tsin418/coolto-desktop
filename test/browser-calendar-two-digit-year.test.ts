import assert from "node:assert/strict";
import test from "node:test";

import { pickCalendarDate } from "../src/desktop/main/browser/browser-calendar-picker.js";
import type { ListPickerHost } from "../src/desktop/main/browser/browser-list-picker.js";
import { parsePageDate } from "../src/browser/page-date.js";
import { miniPage, type MiniElement, type MiniNode } from "./support/mini-dom.js";

// A calendar pick counts as taken however the page writes the day, a two-digit year included.

const two = (value: number) => String(value).padStart(2, "0");

/** A date picker drawn by the page: 6 weeks of cells, arrows for month and year, a title. */
function calendar(start: { year: number; month: number }, options: { format?: (y: number, m: number, d: number) => string; typed?: boolean; partner?: boolean } = {}) {
  const shown = { ...start };
  const layer: Record<string, string> = { position: "absolute", top: "40", display: "none" };
  const format = options.format ?? ((y, m, d) => `${y}-${two(m)}-${two(d)}`);
  let input: MiniElement | undefined;
  let title: MiniElement | undefined;
  const cells: { el?: MiniElement; day: number; month: number; year: number }[] = Array.from({ length: 42 }, () => ({ day: 0, month: 0, year: 0 }));
  const draw = () => {
    const first = new Date(shown.year, shown.month - 1, 1);
    cells.forEach((cell, at) => {
      const date = new Date(shown.year, shown.month - 1, 1 - first.getDay() + at);
      Object.assign(cell, { day: date.getDate(), month: date.getMonth() + 1, year: date.getFullYear() });
      if (!cell.el) return;
      cell.el.childNodes.splice(0, cell.el.childNodes.length, String(cell.day));
      cell.el.setAttribute("class", cell.month === shown.month ? "available" : cell.month < shown.month || cell.year < shown.year ? "prev-month" : "next-month");
    });
    title?.childNodes.splice(0, title.childNodes.length, `${shown.year} 年 ${shown.month} 月`);
  };
  const turn = (months: number) => () => {
    const date = new Date(shown.year, shown.month - 1 + months, 1);
    Object.assign(shown, { year: date.getFullYear(), month: date.getMonth() + 1 });
    draw();
  };
  const button = (label: string, kind: string, months: number): MiniNode => ({ tag: "button", attrs: { type: "button", "aria-label": label, class: kind }, on: { click: turn(months) } });
  const cell = (at: number): MiniNode => ({ tag: "td", children: [""], on: { click: (_event, el) => {
    const picked = cells.find((item) => item.el === el)!;
    input!.value = format(picked.year, picked.month, picked.day);
    layer.display = "none";
  } } });
  const field: MiniNode = { tag: "input", attrs: { "data-fill-id": "f", type: "text", id: "from" }, on: {
    click: (_event, el) => { input = el; layer.display = "block"; },
    // What was only typed is thrown away when the field is left, as most pickers do.
    blur: (_event, el) => { if (!options.typed && !/^\d{4}-\d{2}-\d{2}$|\//u.test(el.value ?? "")) el.value = ""; },
  } };
  const page = miniPage(
    { tag: "div", children: [{ tag: "label", attrs: { for: "from" }, children: ["到岗日期"] }, field,
      ...(options.partner ? [{ tag: "input", attrs: { type: "text", id: "other" } } as MiniNode] : [])] },
    { tag: "div", attrs: { class: "picker-panel" }, style: layer, children: [
      { tag: "div", attrs: { class: "picker-top" }, children: [
        button("前一年", "prev-btn d-arrow-left", -12), button("上个月", "prev-btn arrow-left", -1),
        { tag: "span", attrs: { class: "label" }, children: [""] },
        button("后一年", "next-btn d-arrow-right", 12), button("下个月", "next-btn arrow-right", 1),
      ] },
      { tag: "table", children: Array.from({ length: 6 }, (_, row) => ({ tag: "tr", children: Array.from({ length: 7 }, (_, col) => cell(row * 7 + col)) })) },
    ] },
  );
  title = page.document.querySelector("span")!;
  page.document.querySelectorAll("td").forEach((el, at) => { cells[at]!.el = el; });
  draw();
  const pressed: string[] = [];
  const host: ListPickerHost = { run: async <T>(script: string) => page.run<Promise<T>>(script), check: async (id) => { pressed.push(id); } };
  return { host, value: () => page.document.querySelector("input")!.value, pressed, shown };
}

const pick = (cal: ReturnType<typeof calendar>, value: string) =>
  pickCalendarDate(cal.host, "f", value, parsePageDate(value)!).then(
    (outcome) => outcome.kind === "picked" ? `picked ${outcome.picked.shown}${outcome.picked.waiting ? " (waiting)" : ""}` : `text ${outcome.text}`,
    (error: Error) => error.message);

test("a day two months ahead is reached with the month arrow and picked", async () => {
  const cal = calendar({ year: 2026, month: 12 });
  assert.equal(await pick(cal, "2027-02-15"), "picked 2027-02-15");
  assert.equal(cal.value(), "2027-02-15");
});

test("a day years back is reached with the year arrow first", async () => {
  const cal = calendar({ year: 2026, month: 12 });
  assert.equal(await pick(cal, "2019-07-01"), "picked 2019-07-01");
  assert.equal(cal.value(), "2019-07-01");
  assert.ok(cal.pressed.length <= 15, `${cal.pressed.length} presses`);
});

test("the 31st and the 1st are taken from the month on show, not from its neighbours", async () => {
  const cal = calendar({ year: 2027, month: 3 });
  assert.equal(await pick(cal, "2027-03-31"), "picked 2027-03-31");
  const next = calendar({ year: 2027, month: 5 });
  assert.equal(await pick(next, "2027-05-01"), "picked 2027-05-01");
});

test("a page that writes the day first with a two-digit year", async () => {
  const cal = calendar({ year: 2027, month: 2 }, { format: (y, m, d) => `${two(d)}/${two(m)}/${String(y).slice(2)}` });
  const result = await pick(cal, "2027-02-15");
  assert.equal(cal.value(), "15/02/27", "the calendar did take the day");
  assert.equal(result, "picked 15/02/27");
});
