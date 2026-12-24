/**
 * The last import and export. They live beside the page, so that an import goes on, and can be
 * taken back, after the user has looked at something else.
 */
import { nextTick, ref, shallowRef } from "vue";

import {
  importRecords, undoImport, type ImportedApplication, type ImportOutcome, type SheetImportPorts, type UndoOutcome,
} from "../../../../tracker/sheet/import-run";
import type { SheetRecord } from "../../../../tracker/sheet/plan";
import { askAboutRunningWork } from "../app/running-work";
import { translateFormat } from "../i18n/locale";
import { desktopApi } from "../lib/desktop-api";

export type SheetBatch =
  | { phase: "saving" | "undoing"; done: number; total: number; stopping: boolean }
  | { phase: "saved"; outcome: ImportOutcome; total: number }
  | { phase: "undone"; outcome: UndoOutcome; total: number };

export const sheetBatch = shallowRef<SheetBatch>();
/** Counts the batches that ended, so that the page reads its records again. */
export const sheetChanges = ref(0);

const ports = (): SheetImportPorts => ({
  applications: desktopApi.applications,
  detail: (id) => desktopApi.tracker.detail(id),
});

export function sheetBusy(): boolean {
  return sheetBatch.value?.phase === "saving" || sheetBatch.value?.phase === "undoing";
}

export function stopSheetBatch(): void {
  const batch = sheetBatch.value;
  if (batch?.phase === "saving" || batch?.phase === "undoing") sheetBatch.value = { ...batch, stopping: true };
}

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

export async function startSheetImport(records: readonly SheetRecord[]): Promise<void> {
  if (sheetBusy() || !records.length) return;
  const outcome = await run("saving", records.length, (control) => importRecords(records, ports(), control));
  sheetBatch.value = { phase: "saved", outcome, total: records.length };
  sheetChanges.value += 1;
}

export async function undoSheetImport(): Promise<void> {
  const batch = sheetBatch.value;
  if (batch?.phase !== "saved") return;
  const created: ImportedApplication[] = batch.outcome.created;
  const outcome = await run("undoing", created.length, (control) => undoImport(created, ports(), control));
  sheetBatch.value = { phase: "undone", outcome, total: created.length };
  sheetChanges.value += 1;
}
