import { randomUUID } from "node:crypto";
import { mkdir, open, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import { renameWithRetry } from "../atomic-rename.js";

/**
 * Replaces a small state file so that a crash or a power cut leaves the old content or the
 * new one. Without the flush the rename can reach the disk before the bytes it publishes,
 * and the file comes back empty or zero-filled.
 */
export async function writeFileDurably(path: string, data: string | Uint8Array): Promise<void> {
  const directory = dirname(path);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, data, { mode: 0o600, flush: true });
    await renameWithRetry(temporary, path);
  } catch (error: unknown) {
    await rm(temporary, { force: true }).catch(() => undefined);
    throw error;
  }
  await flushDirectory(directory);
}

/** A file whose bytes never reached the disk before a power cut: empty, or all zeros. */
export function isBlankFile(content: Uint8Array): boolean {
  return content.every((byte) => byte === 0);
}

/** Makes the rename itself last. Windows cannot open a directory, and NTFS journals renames. */
async function flushDirectory(directory: string): Promise<void> {
  if (process.platform === "win32") return;
  const handle = await open(directory, "r").catch(() => undefined);
  if (!handle) return;
  try {
    await handle.sync().catch(() => undefined);
  } finally {
    await handle.close().catch(() => undefined);
  }
}
