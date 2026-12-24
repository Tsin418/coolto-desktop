import assert from "node:assert/strict";
import test from "node:test";

import { applicationRecord } from "./support/tracker-sfc.js";

const orderModule = "../src/desktop/renderer/src/tracker/application-order.js";
const dateModule = "../src/desktop/renderer/src/lib/short-date.js";
const store = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
  getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value); },
} });
const { ref } = await import("vue");
const { sortApplications, useApplicationOrder } = await import(orderModule);
const { shortDate } = await import(dateModule);

const records = [
  applicationRecord("old", { companyName: "云帆 10", appliedAt: "2025-03-01T04:00:00.000Z", updatedAt: "2026-12-20T00:00:00.000Z" }),
  applicationRecord("new", { companyName: "阿里", appliedAt: "2026-12-10T04:00:00.000Z", updatedAt: "2026-12-10T00:00:00.000Z" }),
  applicationRecord("undated", { companyName: "云帆 9", appliedAt: null, createdAt: "2026-06-01T00:00:00.000Z", updatedAt: "2026-12-15T00:00:00.000Z" }),
];
const ids = (order: string) => sortApplications(records, order).map(({ id }: { id: string }) => id);

test("applications are ordered by last change, date of application or company", () => {
  assert.deepEqual(ids("updated"), ["old", "undated", "new"]);
  assert.deepEqual(ids("applied"), ["new", "undated", "old"]);
  assert.deepEqual(ids("company"), ["new", "undated", "old"], "阿里, then 9 before 10");
});

test("each view remembers the order that was chosen for it", () => {
  const view = ref("board");
  const order = useApplicationOrder(view);
  assert.equal(order.value, "updated");
  order.value = "company";
  view.value = "calendar";
  assert.equal(order.value, "applied");
  view.value = "board";
  assert.equal(order.value, "company");
  assert.equal(useApplicationOrder(ref("board")).value, "company", "also after the page was opened again");
  store.set("coolto-tracker-order-board", "nonsense");
  assert.equal(useApplicationOrder(ref("board")).value, "updated");
});

test("a date of another year names the year", () => {
  // The day of this computer, wherever it is.
  const noon = (year: number) => new Date(year, 2, 5, 12).toISOString();
  const now = new Date(2026, 11, 23, 12).getTime();
  assert.equal(shortDate(noon(2026), now), "3/5");
  assert.equal(shortDate(noon(2025), now), "2025/3/5");
});
