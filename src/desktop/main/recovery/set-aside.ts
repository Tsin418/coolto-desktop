import { mkdir, readdir, rm, stat } from "node:fs/promises";
import { dirname, join, relative } from "node:path";

import { renameWithRetry } from "../atomic-rename.js";
import { accountLocalPaths, SET_ASIDE_FOLDER } from "../privacy/local-account-cleanup.js";

const EVERY_OWNER = [
  "conversations", "resume-drafts", "agent-harness", "agent-evidence", "calendar-links", "calendar-files",
  "mail-connections", "delivery-resume-files", "managed-resume-uploads", "onboarding", "onboarding-demo",
  "materials", "local-desktop", "local-desktop-copy", "sync",
];

export interface SetAsideInput {
  userData: string;
  apiBaseUrl: string;
  /** Unknown when the identity file itself is damaged. */
  ownerId?: string | undefined;
  /** Only the database, for when everything else still opens. */
  databaseOnly?: boolean;
  now?: Date;
}

/**
 * Moves the data out of the way so the app can start with an empty workspace. The database goes
 * last: until everything else has moved, the app keeps showing that the data does not open.
 */
export async function setAsideLocalData(input: SetAsideInput): Promise<void> {
  const { userData, apiBaseUrl, ownerId } = input;
  const paths = ownerId
    ? accountLocalPaths(apiBaseUrl, ownerId, userData)
      .filter(({ rootName }) => !input.databaseOnly || rootName === "sync").map(({ path }) => path)
    : EVERY_OWNER.map((name) => join(userData, name));
  const database = join(userData, "sync");
  paths.sort((left, right) => Number(left.startsWith(database)) - Number(right.startsWith(database)));
  const folder = join(userData, SET_ASIDE_FOLDER, await freeName(userData, input.now ?? new Date()));
  for (const path of paths) {
    if (!await exists(path)) continue;
    const target = join(folder, relative(userData, path));
    await mkdir(dirname(target), { recursive: true, mode: 0o700 });
    await renameWithRetry(path, target);
  }
}

/** Without a known owner the app cannot tell whose files these are, so a clear takes all of them. */
export async function removeEveryOwnersData(userData: string): Promise<void> {
  const failures: string[] = [];
  for (const name of [...EVERY_OWNER, SET_ASIDE_FOLDER]) {
    await rm(join(userData, name), { recursive: true, force: true, maxRetries: 5 })
      .catch(() => { failures.push(name); });
  }
  if (failures.length > 0) throw new Error("本机账号数据仍有目录未清除");
}

/** 2026-12-22, then 2026-12-22-2: a second try on the same day keeps the first folder. */
async function freeName(userData: string, now: Date): Promise<string> {
  const pad = (value: number): string => String(value).padStart(2, "0");
  const day = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const taken = new Set(await readdir(join(userData, SET_ASIDE_FOLDER)).catch(() => []));
  for (let count = 1; ; count += 1) {
    const name = count === 1 ? day : `${day}-${count}`;
    if (!taken.has(name)) return name;
  }
}

async function exists(path: string): Promise<boolean> {
  return stat(path).then(() => true, () => false);
}
