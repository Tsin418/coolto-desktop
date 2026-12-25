/** The list of the latest imports: what it holds at most, and how it changes. */
import type { SheetImportBatch, SheetImportItem } from "../../desktop/shared/types/sheet-batches.js";

export const MAX_IMPORT_BATCHES = 5;
/** Over all batches together. A batch that does not fit any more goes whole: half an undo would mislead. */
export const MAX_IMPORT_ITEMS = 5_000;
export const IMPORT_BATCH_DAYS = 30;

/** Newest first, without what is too old or does not fit. */
export function withinLimits(batches: readonly SheetImportBatch[], now: number): SheetImportBatch[] {
  const oldest = now - IMPORT_BATCH_DAYS * 86_400_000;
  const newest = batches.filter(({ createdAt, items }) => items.length > 0 && Date.parse(createdAt) >= oldest)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
    .slice(0, MAX_IMPORT_BATCHES);
  let room = MAX_IMPORT_ITEMS;
  return newest.filter(({ items }) => (room -= items.length) >= 0);
}

export function addImported(
  batches: readonly SheetImportBatch[], batchId: string, item: SheetImportItem, now: number,
): SheetImportBatch[] {
  const batch = batches.find(({ id }) => id === batchId) ?? { id: batchId, createdAt: new Date(now).toISOString(), items: [] };
  // The one import that is longer than the list holds keeps its first records.
  const items = batch.items.length < MAX_IMPORT_ITEMS ? [...batch.items, item] : batch.items;
  return withinLimits([{ ...batch, items }, ...batches.filter(({ id }) => id !== batchId)], now);
}

export function forgetImported(
  batches: readonly SheetImportBatch[], batchId: string, ids: readonly string[], now: number,
): SheetImportBatch[] {
  const gone = new Set(ids);
  return withinLimits(batches.map((batch) => batch.id === batchId
    ? { ...batch, items: batch.items.filter(({ id }) => !gone.has(id)) } : batch), now);
}

export function isImportedItem(value: unknown): value is SheetImportItem {
  const item = value as Partial<SheetImportItem> | null;
  return Boolean(item && typeof item === "object" && isText(item.id, 200) && item.id && isText(item.label, 700) &&
    isText(item.stamp, 4_000) && (item.job === undefined || isText(item.job, 200)));
}

/** A damaged entry loses only itself. */
export function savedImportBatches(value: unknown): SheetImportBatch[] {
  if (!Array.isArray(value)) return [];
  return (value as Array<Partial<SheetImportBatch> | null>).flatMap((batch) =>
    batch && isText(batch.id, 200) && isText(batch.createdAt, 40) && Array.isArray(batch.items)
      ? [{ id: batch.id, createdAt: batch.createdAt, items: batch.items.filter(isImportedItem) }] : []);
}

function isText(value: unknown, limit: number): value is string {
  return typeof value === "string" && value.length <= limit;
}
