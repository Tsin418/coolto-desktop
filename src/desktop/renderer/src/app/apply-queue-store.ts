import type { QueueState } from "./use-apply-queue";

/**
 * Where a queue of applications stopped, so that it goes on after the page is loaded again. Kept in
 * this window's storage: it is no part of a backup, and "clear local data" empties it.
 */
const KEY = "coolto-apply-queue";
/** Ids and rule texts only: a company name is read again from the application. */
type Stored = Omit<QueueState, "reasons" | "last"> & { reasons: [jdId: string, reason: string][]; last?: string };
const storage = (): Storage | undefined => (globalThis as { window?: { localStorage?: Storage } }).window?.localStorage;

export function writeQueue(state: QueueState | undefined): void {
  try {
    if (state) storage()?.setItem(KEY, JSON.stringify({ ...state, reasons: [...state.reasons], last: state.last?.applicationId }));
    else storage()?.removeItem(KEY);
  } catch { /* kept until the window closes */ }
}

/** `last` comes back without its name. */
export function readQueue(): QueueState | undefined {
  try {
    const value = JSON.parse(storage()?.getItem(KEY) ?? "null") as Stored | null;
    const valid = value && Array.isArray(value.ids) && value.ids.every((id) => typeof id === "string")
      && Number.isInteger(value.index) && value.index >= 0 && value.index < value.ids.length;
    if (!valid) return undefined;
    const { last, ...rest } = value;
    return {
      ...rest, carried: value.carried ?? {}, reasons: new Map(value.reasons),
      ...(typeof last === "string" ? { last: { applicationId: last, name: "" } } : {}),
    };
  } catch { return undefined; }
}
