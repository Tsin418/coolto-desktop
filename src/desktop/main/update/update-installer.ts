import { spawn } from "node:child_process";
import { constants } from "node:fs";
import { access, readdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join, posix } from "node:path";

const EXIT_WAIT_SECONDS = 300;

export interface ReplaceScriptInput {
  appPath: string;
  exePath: string;
  stagingDir: string;
  appName: string;
  zipName: string;
  /** Command used to relaunch the new app after replacement (tests stub it). */
  launchCommand?: string;
  /** Shell that runs the script; injected for tests. */
  bash?: string;
}

export interface ReplaceScriptResult {
  script: string;
  scriptPath: string;
}

/**
 * Locates the .app bundle from the running executable path
 * (<bundle>/Contents/MacOS/<name>).
 */
export function locateAppBundle(exePath: string): string {
  return posix.resolve(posix.dirname(exePath), "..", "..");
}

export function buildReplaceScript(
  input: ReplaceScriptInput,
): ReplaceScriptResult {
  const {
    appPath,
    exePath,
    stagingDir,
    appName,
    zipName,
    launchCommand = "open -n",
  } = input;
  // The script only runs on macOS; posix joins keep it identical when built elsewhere (tests).
  const newApp = posix.join(stagingDir, appName);
  const backup = posix.join(stagingDir, "backup", appName);
  const scriptPath = posix.join(stagingDir, "replace.sh");
  const pgrepPattern = `[${exePath.charAt(0)}]${escapeRegex(exePath.slice(1))}`;
  const script = [
    "#!/bin/bash",
    "set -u",
    `APP=${shellQuote(appPath)}`,
    `NEW_APP=${shellQuote(newApp)}`,
    `BACKUP=${shellQuote(backup)}`,
    `STAGED=${shellQuote(stagingDir)}`,
    "MOVED=0",
    `relaunch() { ${launchCommand} "$APP"; }`,
    // The app already quit: every failure puts the old bundle back and reopens it.
    "fail() {",
    '  if [ "$MOVED" = 1 ]; then rm -rf "$APP"; mv "$BACKUP" "$APP"; fi',
    '  echo "$1" > "$STAGED/replace.log"',
    "  relaunch",
    "  exit 1",
    "}",
    // Never swap the bundle under a running app: its unsaved-draft prompt may stay
    // open for a while. A cancelled quit kills this script (see dispatchReplaceScript).
    "WAITED=0",
    `while pgrep -f ${shellQuote(pgrepPattern)} >/dev/null 2>&1; do`,
    `  if [ "$WAITED" -ge ${EXIT_WAIT_SECONDS} ]; then fail still-running; fi`,
    "  WAITED=$((WAITED + 1))",
    "  sleep 1",
    "done",
    `mkdir -p "$STAGED/backup"`,
    'if [ -d "$APP" ]; then',
    '  if ! mv "$APP" "$BACKUP"; then fail backup-failed; fi',
    "  MOVED=1",
    "fi",
    'if [ ! -d "$NEW_APP" ]; then fail missing-new-app; fi',
    'if ! mv "$NEW_APP" "$APP"; then fail replace-failed; fi',
    'rm -rf "$STAGED/backup"',
    `rm -f "$STAGED/${zipName}" "$STAGED/replace.sh"`,
    'echo "ok" > "$STAGED/replace.log"',
    "relaunch",
  ].join("\n");
  return { script, scriptPath };
}

/**
 * Refuses an install the replace script could not complete: a read-only DMG
 * mount, an App Translocation mount or a folder the user cannot write
 * (standard user in /Applications) makes `mv "$APP"` fail after the app quit.
 */
export async function assertAppLocationWritable(appPath: string): Promise<void> {
  await access(dirname(appPath), constants.W_OK);
}

/** Scans the staging root for a leftover backup from an interrupted update. */
export async function findPendingBackup(
  stagingRoot: string,
): Promise<string | null> {
  try {
    const entries = await readdir(stagingRoot, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const backupDir = join(stagingRoot, entry.name, "backup");
      try {
        const contents = await readdir(backupDir);
        if (contents.some((name) => name.endsWith(".app"))) {
          return join(stagingRoot, entry.name);
        }
      } catch {
        // no backup in this staging entry
      }
    }
  } catch {
    // staging root missing or unreadable
  }
  return null;
}

export async function findAppBundleInStaging(
  stagingDir: string,
): Promise<string | null> {
  try {
    const entries = await readdir(stagingDir);
    const bundle = entries.find((name) => name.endsWith(".app"));
    return bundle ? join(stagingDir, bundle) : null;
  } catch {
    return null;
  }
}

/**
 * Writes the replacement script and dispatches it as a detached process that
 * survives the app quitting. Returns after the script is dispatched, with a function
 * that stops it: until the app has exited it only waits.
 */
export async function dispatchReplaceScript(
  input: ReplaceScriptInput,
): Promise<() => void> {
  await assertAppLocationWritable(input.appPath);
  const { script, scriptPath } = buildReplaceScript(input);
  await writeFile(scriptPath, script, { mode: 0o755 });
  const child = spawn(input.bash ?? "/bin/bash", [scriptPath], {
    detached: true,
    stdio: "ignore",
  });
  child.unref();
  return () => { child.kill(); };
}

/**
 * Recovers a backup left by an interrupted update: restores it over the app
 * bundle if the current bundle is missing, then cleans the staging entry.
 * Returns true when a recovery happened.
 */
export async function recoverPendingBackup(
  stagingRoot: string,
  appPath: string,
): Promise<boolean> {
  const staging = await findPendingBackup(stagingRoot);
  if (!staging) return false;
  const backupBundle = await findAppBundleInStaging(join(staging, "backup"));
  const currentMissing = await pathMissing(join(appPath, "Contents", "Info.plist"));
  if (currentMissing && backupBundle) {
    await rename(backupBundle, appPath);
  }
  await rm(staging, { recursive: true, force: true });
  return true;
}

async function pathMissing(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return false;
  } catch {
    return true;
  }
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Single-quoted bash word; an apostrophe becomes '\'' so "Amy's Apps" stays one path. */
function shellQuote(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`;
}
