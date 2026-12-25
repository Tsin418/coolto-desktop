import assert from "node:assert/strict";
import test from "node:test";

import type { SheetImportBatch, SheetImportItem } from "../src/desktop/shared/types.js";
import { settle } from "./support/renderer-mount.js";

const NONE = { interviews: [], notes: [], reminders: [] };
const recorded: SheetImportItem[] = [];
const deletes: unknown[][] = [];
let batches: SheetImportBatch[] = [];
const applications = {
  get: async (id: string) => ({ id, updatedAt: "t", status: "applied" }),
  list: async () => ({ items: [] }), prepareCreate: async () => ({ id: "create", jd: { id: "jd-1", created: false } }),
  prepareDelete: async (...input: unknown[]) => { deletes.push(input); return { id: `delete ${String(input[0])}` }; },
  executeProposal: async (id: string) => id === "create" ? { id: "new", jdId: "jd-1" } : {},
  importBatches: {
    list: async () => batches,
    record: async ({ item }: { item: SheetImportItem }) => { recorded.push(item); },
    forget: async () => undefined,
  },
};
(globalThis as unknown as { window: unknown }).window = { coolto: {
  applications, tracker: { detail: async () => NONE },
  calendar: { linkedInterviews: async (id: string) => id === "in-calendar" ? ["interview"] : [] },
} };
const windowModule = "../src/desktop/renderer/src/tracker/use-sheet-batch.js";
const { sheetBatch, startSheetImport, undoSheetImport } = await import(windowModule);

const batch = (...items: SheetImportItem[]): SheetImportBatch => ({ id: "earlier", createdAt: "2026-12-24T00:00:00.000Z", items });

test("an import knows the jobs that earlier ones brought in, and the undo passes them on", async () => {
  batches = [batch({ id: "old", label: "甲 · 后端", stamp: "t|applied", job: "jd-1" })];
  await startSheetImport([{ companyName: "甲", roleName: "后端" }]);
  await settle();
  assert.deepEqual(recorded, [{ id: "new", label: "甲 · 后端", stamp: "t|applied", job: "jd-1" }]);
  await undoSheetImport();
  assert.deepEqual(deletes, [["new", "jd-1"]]);
});

test("an earlier import is taken back but for the interview that is in the calendar of the system", async () => {
  await undoSheetImport(batch({ id: "plain", label: "乙 · 测试", stamp: "t|applied" }, { id: "in-calendar", label: "丙 · 运营", stamp: "t|applied" }));
  assert.equal(sheetBatch.value.phase, "undone");
  assert.equal(sheetBatch.value.outcome.removed, 1);
  assert.deepEqual(sheetBatch.value.outcome.kept.map(({ id }: SheetImportItem) => id), ["in-calendar"]);
});
