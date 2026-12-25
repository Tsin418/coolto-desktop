import { lstat, readdir, unlink } from "node:fs/promises";
import { join } from "node:path";

/** The folders whose stores save by writing a temporary file and renaming it over the old one. */
const STORES = [
  "agent-evidence", "agent-harness", "ai-provider", "ai-usage", "apply-drafts", "calendar-links", "conversations",
  "delivery-resume-files", "job-search", "local-desktop", "local-desktop-copy", "mail-connections", "materials",
  "onboarding", "reply-sources", "resume-drafts", "sheet-import", "sync",
];
/**
 * Exactly what those stores call it: "<file>.<uuid>.tmp", in the material library "<file>.<16 hex>.tmp".
 * A resume draft is "<id>.coolto-resume", the key of the material library "repository.key".
 */
const OWN_NAME =
  /\.(?:coolto(?:-resume)?|enc|json|key)\.(?:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|[0-9a-f]{16})\.tmp$/u;

/**
 * A save that was cut off by a kill or a power cut leaves its temporary file, with the whole
 * (encrypted) content in it, and nothing ever looked at it again. Call this before the first store
 * opens. Only one Coolto runs per profile, so what is older than this process is nobody's any more.
 */
export async function removeLeftoverTemporaryFiles(
  userData: string,
  startedAt = Date.now() - process.uptime() * 1_000,
): Promise<void> {
  await Promise.all(STORES.map(async (store) => {
    const folder = join(userData, store);
    const scopes = await sweep(folder, startedAt);
    await Promise.all(scopes.map((scope) => sweep(join(folder, scope), startedAt)));
  }));
}

/** Removes the leftovers of one folder and names the folders in it; links are not followed. */
async function sweep(folder: string, startedAt: number): Promise<string[]> {
  const entries = await readdir(folder, { withFileTypes: true }).catch(() => []);
  await Promise.all(entries.filter((entry) => entry.isFile() && OWN_NAME.test(entry.name)).map(async (entry) => {
    const path = join(folder, entry.name);
    const file = await lstat(path).catch(() => undefined);
    // A file that is locked now goes at the next start.
    if (file?.isFile() && file.mtimeMs < startedAt) await unlink(path).catch(() => undefined);
  }));
  return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
}
