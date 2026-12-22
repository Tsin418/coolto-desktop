import { lstat, realpath, rm } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

import { resolvesInPlace } from "../owned-real-path.js";

export const SYNC_DATABASE_FILE = "local-sync.sqlite";

export function assertOwnedSyncDirectory(
  syncRoot: string,
  accountDirectory: string,
): void {
  const root = resolve(syncRoot);
  const target = resolve(accountDirectory);
  const child = relative(root, target);
  if (!child || isAbsolute(child) || child === ".." || child.startsWith(`..${sep}`) || child.includes(`${sep}${sep}`)) {
    throw new Error("拒绝删除同步根目录之外的本地数据");
  }
  if (child.includes(sep)) {
    throw new Error("拒绝删除非账号级同步目录");
  }
}
export async function assertOwnedSyncDirectoryTarget(
  syncRoot: string,
  accountDirectory: string,
): Promise<void> {
  assertOwnedSyncDirectory(syncRoot, accountDirectory);
  const rootReal = await existingRealPath(syncRoot);
  if (!rootReal) return;
  const userData = dirname(resolve(syncRoot));
  if (!await resolvesInPlace(userData, syncRoot, rootReal)) {
    throw new Error("拒绝删除链接同步根目录");
  }
  const info = await lstat(accountDirectory).catch((error: unknown) => {
    if (isMissing(error)) return undefined;
    throw error;
  });
  if (!info) return;
  if (info.isSymbolicLink()) throw new Error("拒绝删除链接同步目录");
  const targetReal = await realpath(accountDirectory);
  assertOwnedSyncDirectory(rootReal, targetReal);
  if (!await resolvesInPlace(userData, accountDirectory, targetReal)) {
    throw new Error("拒绝删除链接同步目录");
  }
}

/**
 * Deletes an account's sync directory, database first. Windows refuses to delete a file that
 * another program holds open; with the key gone and the database left behind, the rows could
 * never be read again. While the database is held, the clear fails and can be repeated.
 */
export async function removeSyncDirectory(accountDirectory: string): Promise<void> {
  for (const name of [SYNC_DATABASE_FILE, `${SYNC_DATABASE_FILE}-wal`, `${SYNC_DATABASE_FILE}-shm`]) {
    // `recursive` is what makes `maxRetries` count for a single file.
    await rm(join(accountDirectory, name), { recursive: true, force: true, maxRetries: 5 });
  }
  await rm(accountDirectory, { recursive: true, force: true, maxRetries: 5 });
}

async function existingRealPath(path: string): Promise<string | undefined> {
  try { return await realpath(path); } catch (error: unknown) {
    if (isMissing(error)) return undefined;
    throw error;
  }
}

function isMissing(error: unknown): boolean {
  return error instanceof Error && "code" in error &&
    (error as NodeJS.ErrnoException).code === "ENOENT";
}
