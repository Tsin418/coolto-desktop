import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join, win32 } from "node:path";

/** Longest plain path (MAX_PATH 260 including the terminator) electron.exe can open. */
export const WINDOWS_UPLOAD_PATH_MAX = 259;

export function exceedsUploadPathLimit(
  path: string,
  platform: NodeJS.Platform = process.platform,
): boolean {
  return platform === "win32" && path.length > WINDOWS_UPLOAD_PATH_MAX;
}

/**
 * Path to hand to a page's file input. electron.exe is not long-path aware:
 * past MAX_PATH, Chromium reads a plain path as an empty file (NotFoundError)
 * while reading the same file, with the same File.name, through its \\?\ form.
 */
export function browserUploadPath(
  path: string,
  platform: NodeJS.Platform = process.platform,
): string {
  return exceedsUploadPathLimit(path, platform) ? win32.toNamespacedPath(path) : path;
}

/**
 * Writes `<root>/<8 hex>/<filename>`: an 8-character folder instead of a
 * 36-character UUID leaves the employer-visible original name most of the
 * path budget, so a long name rarely needs the \\?\ form at all.
 */
export async function writeUploadStagingCopy(
  root: string,
  filename: string,
  content: Uint8Array,
): Promise<string> {
  await mkdir(root, { recursive: true, mode: 0o700 });
  for (let attempt = 0; ; attempt += 1) {
    const directory = join(root, randomBytes(4).toString("hex"));
    try {
      await mkdir(directory, { mode: 0o700 });
    } catch (error: unknown) {
      const code = (error as NodeJS.ErrnoException | null)?.code;
      if (code !== "EEXIST" || attempt >= 4) throw error;
      continue;
    }
    const path = join(directory, filename);
    await writeFile(path, content, { mode: 0o600 });
    return browserUploadPath(path);
  }
}
