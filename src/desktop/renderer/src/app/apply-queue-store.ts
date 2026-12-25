import type { QueueState } from "./use-apply-queue";

/**
 * Where a queue of applications stopped, so that it goes on after the page is loaded again. Kept in
 * this window's storage: it is no part of a backup, and "clear local data" empties it.
 */
const KEY = "coolto-apply-queue";
type Stored = Omit<QueueState, "reasons"> & { reasons: [jdId: string, reason: string][] };
const storage = (): Storage | undefined => (globalThis as { window?: { localStorage?: Storage } }).window?.localStorage;

export function writeQueue(state: QueueState | undefined): void {
  try {
    if (state) storage()?.setItem(KEY, JSON.stringify({ ...state, reasons: [...state.reasons] }));
    else storage()?.removeItem(KEY);
  } catch { /* kept until the window closes */ }
}

export function readQueue(): QueueState | undefined {
  try {
    const value = JSON.parse(storage()?.getItem(KEY) ?? "null") as Stored | null;
    const valid = value && Array.isArray(value.ids) && value.ids.every((id) => typeof id === "string")
      && Number.isInteger(value.index) && value.index >= 0 && value.index < value.ids.length;
    return valid ? { ...value, carried: value.carried ?? {}, reasons: new Map(value.reasons) } : undefined;
  } catch { return undefined; }
}
