import type { IpcMain } from "electron";

import {
  executeLocalClear,
  type LocalClearOperations,
  type LocalClearResult,
  type LocalClearScope,
} from "./privacy/local-clear-service.js";
import type { UnfinishedChange } from "./privacy/unfinished-change.js";

export interface ClearLocalDataTargets {
  conversations: { clearAll(): Promise<void> };
  resumeDrafts: { clearAll(): Promise<void> };
  selectedFiles: { clear(): void };
  applyDrafts: { clearAll(): Promise<void> };
  deliveryResumeFiles: { clearAll(): Promise<void> };
  syncStore: { purgeLocal(): void };
  agentHarness: { clearAll(): Promise<void> };
  mailConnections: { clearAll(): Promise<void> };
  calendar: { clearAll(): Promise<void> };
  managedResumeUploads: { clearAll(): Promise<void> };
  onboarding?: { clearLocal(): Promise<void> };
  material?: { host: { clearLocalData(): Promise<void> } };
}

export async function clearLocalData(targets: ClearLocalDataTargets): Promise<void> {
  const steps: Array<() => void | Promise<void>> = [
    // First, so the material host and its OCR worker release their files.
    () => targets.material?.host.clearLocalData(),
    () => targets.conversations.clearAll(),
    () => targets.onboarding?.clearLocal(),
    () => targets.resumeDrafts.clearAll(),
    () => targets.agentHarness.clearAll(),
    () => targets.mailConnections.clearAll(),
    () => targets.calendar.clearAll(),
    () => targets.managedResumeUploads.clearAll(),
    () => targets.deliveryResumeFiles.clearAll(),
    () => targets.applyDrafts.clearAll(),
    () => targets.selectedFiles.clear(),
    () => targets.syncStore.purgeLocal(),
  ];
  // One locked file (common on Windows) must not leave every later target intact.
  const failures: unknown[] = [];
  for (const step of steps) {
    try { await step(); } catch (error: unknown) { failures.push(error); }
  }
  if (failures.length === 1) throw failures[0];
  if (failures.length > 1) throw new AggregateError(failures, "本地数据仍有部分未清除");
}

export interface ClearLocalBusinessServices extends Omit<ClearLocalDataTargets, "syncStore"> {
  agent: { isRunning: boolean };
}

export interface ClearLocalIpcInput {
  services: () => ClearLocalBusinessServices | undefined;
  getCurrentOwner?: () => { ownerId: string } | undefined;
  scopeForOwner?: (ownerId: string) => LocalClearScope;
  quiesce(): Promise<void>;
  clearSync(): Promise<void>;
  clearBrowser(scope?: LocalClearScope): Promise<void>;
  clearRendererStorage(): Promise<void>;
  /** The saved AI API key, and what older versions kept to sign in. */
  clearCredentials(): Promise<void>;
  closeWorkspace(): Promise<void>;
  clearAccountDirectories?(ownerId: string): Promise<void>;
  /** Drops cached per-user services; the reloaded page restores the same local user. */
  resetServices?(): Promise<void>;
  /** Says at the next start that a clear was cut off. */
  unfinished?: UnfinishedChange;
}
export function createLocalClearOperations(
  input: ClearLocalIpcInput,
  ownerId?: string,
  allowMissingOwner = false,
): LocalClearOperations {
  const services = input.services();
  const ensureOwner = (): void => {
    if (!ownerId || !input.getCurrentOwner) return;
    const current = input.getCurrentOwner();
    if (!current && allowMissingOwner) return;
    if (current?.ownerId !== ownerId) {
      throw new Error("账号切换期间拒绝清除");
    }
  };
  return {
    agentRunning: services?.agent.isRunning ?? false,
    ...(ownerId && input.scopeForOwner ? { scope: input.scopeForOwner(ownerId) } : {}),
    quiesce: async () => {
      ensureOwner();
      await input.quiesce();
      ensureOwner();
    },
    clearSync: async () => { ensureOwner(); await input.clearSync(); ensureOwner(); },
    clearBusiness: async () => {
      ensureOwner();
      if (services) {
        await clearLocalData({ ...services, syncStore: { purgeLocal: () => undefined } });
      }
      ensureOwner();
      if (ownerId && input.clearAccountDirectories) await input.clearAccountDirectories(ownerId);
    },
    clearBrowser: async (scope) => { ensureOwner(); await input.clearBrowser(scope); ensureOwner(); },
    clearRendererStorage: async () => { ensureOwner(); await input.clearRendererStorage(); ensureOwner(); },
    clearCredentials: async () => { ensureOwner(); await input.clearCredentials(); ensureOwner(); },
    closeWorkspace: async () => { ensureOwner(); await input.closeWorkspace(); },
  };
}

export async function clearCurrentOwner(input: ClearLocalIpcInput): Promise<LocalClearResult> {
  const owner = input.getCurrentOwner?.();
  const clear = () => executeLocalClear(createLocalClearOperations(input, owner?.ownerId));
  const result = await (input.unfinished?.during("clear", clear) ?? clear());
  // Cached services hold the sync store the clear just closed; keeping them would
  // fail every database read after the page reloads with the same local user. Only a
  // full clear reloads the page: after a partial one the closed database is not opened
  // again, so rebuilt services would fail too, and a reset could rewrite task state.
  if (result.status === "cleared") await input.resetServices?.().catch(() => undefined);
  return result;
}

/** Sign-ins, cookies and cache of the in-app browser, and nothing else. */
export async function clearBrowserOnly(input: ClearLocalIpcInput): Promise<LocalClearResult["status"]> {
  if (input.services()?.agent.isRunning) return "blocked";
  const owner = input.getCurrentOwner?.();
  try {
    await input.clearBrowser(owner && input.scopeForOwner?.(owner.ownerId));
    return "cleared";
  } catch {
    return "partial_failure";
  }
}

export const CLEAR_LOCAL_DATA_IPC_CHANNELS = ["data:clear-local", "data:clear-browser"] as const;

export function registerClearLocalDataIpc(
  ipcMain: IpcMain,
  input: ClearLocalIpcInput,
): void {
  ipcMain.handle("data:clear-local", () => clearCurrentOwner(input));
}

export function registerClearBrowserDataIpc(ipcMain: IpcMain, input: ClearLocalIpcInput): void {
  ipcMain.handle("data:clear-browser", () => clearBrowserOnly(input));
}
