import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

type KeyApp = Pick<Electron.App, "isPackaged" | "getPath" | "getAppPath" | "commandLine" | "whenReady" | "quit">;
type StartProcess = (args: string[]) => void;

/** Marks the short-lived process that only makes the key. */
export const KEY_SETUP_SWITCH = "coolto-storage-key-setup";
const SETUP_LIMIT_MS = 15_000;
/** Chromium writes the key by itself after ten seconds; the page calls a start slow after twenty. */
const WAIT_LIMIT_MS = 14_000;

let onDisk: Promise<void> = Promise.resolve();

/**
 * On Windows the key of safeStorage lies in Chromium's file "Local State". A first start makes
 * the key in memory and writes that file ten seconds later or when the app quits, and no Electron
 * call writes it sooner. A Coolto that was killed before that left data nobody could open again.
 *
 * So a first start lets a second process make the key and quit, which writes the file, before
 * this one reads it. Call it after the single instance lock and before `ready`: two first starts
 * at once would each make a key. macOS keeps the key in the login keychain, not in this file.
 */
export function putStorageKeyOnDisk(
  app: KeyApp, start: StartProcess = startAndWait, platform: NodeJS.Platform = process.platform,
): void {
  if (platform !== "win32") return;
  const userData = app.getPath("userData");
  if (holdsStorageKey(userData)) return;
  try {
    start([...(app.isPackaged ? [] : [app.getAppPath()]), `--${KEY_SETUP_SWITCH}`, `--user-data-dir=${userData}`]);
  } catch (error: unknown) {
    console.warn("[storage-key] the key could not be made ahead", error);
  }
  if (!holdsStorageKey(userData)) onDisk = waitForStorageKey(userData);
}

/** Resolves once data encrypted now can still be opened after a crash. Nothing lasting is written before. */
export function storageKeyOnDisk(): Promise<void> {
  return onDisk;
}

/** True in the process that `putStorageKeyOnDisk` starts, which must do nothing else. */
export function runsStorageKeySetup(app: KeyApp, storage: Pick<Electron.SafeStorage, "isEncryptionAvailable">): boolean {
  if (!app.commandLine.hasSwitch(KEY_SETUP_SWITCH)) return false;
  void app.whenReady().then(() => {
    storage.isEncryptionAvailable();
    // Not app.exit(): right after `ready` that ends without writing the file.
    app.quit();
  });
  return true;
}

function startAndWait(args: string[]): void {
  const { error } = spawnSync(process.execPath, args, { stdio: "ignore", timeout: SETUP_LIMIT_MS, windowsHide: true });
  if (error) throw error;
}

async function waitForStorageKey(userData: string): Promise<void> {
  for (const end = Date.now() + WAIT_LIMIT_MS; Date.now() < end;) {
    if (holdsStorageKey(userData)) return;
    await delay(100);
  }
  console.warn("[storage-key] the key is still not on disk");
}

function holdsStorageKey(userData: string): boolean {
  try {
    const state = JSON.parse(readFileSync(join(userData, "Local State"), "utf8")) as { os_crypt?: { encrypted_key?: unknown } };
    return typeof state.os_crypt?.encrypted_key === "string" && state.os_crypt.encrypted_key !== "";
  } catch {
    return false;
  }
}
