/**
 * The last import and export. They live beside the page, so that an import goes on, and can be
 * taken back, after the user has looked at something else. What an import created is also written
 * down on this computer, so that it can still be taken back after a restart.
 */
import { nextTick, ref, shallowRef } from "vue";

import {
  importRecords, undoImport, type ImportedApplication, type ImportOutcome, type SheetImportPorts, type UndoOutcome,
} from "../../../../tracker/sheet/import-run";
import type { SheetRecord } from "../../../../tracker/sheet/plan";
import { askAboutRunningWork } from "../app/running-work";
import { translateFormat } from "../i18n/locale";
import { desktopApi } from "../lib/desktop-api";
import type { SheetImportBatch } from "../../../shared/types.js";
import { linkedCalendarInterviews } from "./calendar-release";

export type SheetBatch =
  | { phase: "saving" | "undoing"; done: number; total: number; stopping: boolean }
  | { phase: "saved"; batchId: string; outcome: ImportOutcome; total: number }
  | { phase: "undone"; outcome: UndoOutcome; total: number };

export const sheetBatch = shallowRef<SheetBatch>();
/** Counts the batches that ended, so that the page reads its records again. */
export const sheetChanges = ref(0);

const ports = (): SheetImportPorts => ({
  applications: desktopApi.applications,
  detail: (id) => desktopApi.tracker.detail(id),
  inCalendar: async (id) => (await linkedCalendarInterviews(id)).length > 0,
});

export function sheetBusy(): boolean {
  return sheetBatch.value?.phase === "saving" || sheetBatch.value?.phase === "undoing";
}

export function stopSheetBatch(): void {
  const batch = sheetBatch.value;
  if (batch?.phase === "saving" || batch?.phase === "undoing") sheetBatch.value = { ...batch, stopping: true };
}

/** Only the undo after a restart depends on it, so a disk that refuses does not stop anything. */
const written = (write: () => Promise<void>): void => { void Promise.resolve().then(write).catch(() => undefined); };

async function run<T>(
  phase: "saving" | "undoing", total: number,
  work: (control: { stopped(): boolean; onProgress(done: number): void }) => Promise<T>,
): Promise<T> {
  sheetBatch.value = { phase, done: 0, total, stopping: false };
  const current = () => sheetBatch.value as Extract<SheetBatch, { done: number }>;
  const done = work({
    stopped: () => current().stopping,
    onProgress: (count) => { sheetBatch.value = { ...current(), done: count }; },
  });
  running = done;
  return done;
}

let running: Promise<unknown> = Promise.resolve();
askAboutRunningWork({
  name() {
    const batch = sheetBatch.value;
    if (batch?.phase !== "saving" && batch?.phase !== "undoing") return undefined;
    const { done, total } = batch;
    return batch.phase === "saving" ? translateFormat("表格导入（{done} / {total}）", { done, total })
      : translateFormat("撤销导入（{done} / {total}）", { done, total });
  },
  async stop() { stopSheetBatch(); await running; await nextTick(); },
});

async function broughtBefore(): Promise<string[]> {
  const batches = await desktopApi.applications.importBatches.list().catch(() => []);
  return batches.flatMap(({ items }) => items.flatMap(({ job }) => job ?? []));
}

export async function startSheetImport(records: readonly SheetRecord[]): Promise<void> {
  if (sheetBusy() || !records.length) return;
  const batchId = crypto.randomUUID();
  const outcome = await run("saving", records.length, async (control) => importRecords(records, ports(), {
    ...control, brought: await broughtBefore(),
    onCreated: (item) => written(() => desktopApi.applications.importBatches.record({ batchId, item })),
  }));
  sheetBatch.value = { phase: "saved", batchId, outcome, total: records.length };
  sheetChanges.value += 1;
}

/** Takes back the import that just ended, or one that was written down earlier. */
export async function undoSheetImport(earlier?: SheetImportBatch): Promise<void> {
  const batch = sheetBatch.value;
  if (sheetBusy() || (!earlier && batch?.phase !== "saved")) return;
  const batchId = earlier?.id ?? (batch as Extract<SheetBatch, { phase: "saved" }>).batchId;
  const created: ImportedApplication[] = earlier?.items ?? (batch as Extract<SheetBatch, { phase: "saved" }>).outcome.created;
  const outcome = await run("undoing", created.length, (control) => undoImport(created, ports(), {
    ...control, onSettled: ({ id }) => written(() => desktopApi.applications.importBatches.forget({ batchId, ids: [id] })),
  }));
  sheetBatch.value = { phase: "undone", outcome, total: created.length };
  sheetChanges.value += 1;
}
