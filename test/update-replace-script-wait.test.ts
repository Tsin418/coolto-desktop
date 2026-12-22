import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import test from "node:test";
import { promisify } from "node:util";

import { buildReplaceScript, dispatchReplaceScript } from
  "../src/desktop/main/update/update-installer.js";
import { bashPath, POSIX_BASH, requiresBash } from "./support/posix-bash.js";

const execFileAsync = promisify(execFile);

// Sourced by bash before the script. pgrep reports the app as running for the first
// RUNNING_POLLS polls, sleep returns at once, and every mv is logged with the poll it
// happened at, so a swap under a still running app shows up.
const BASH_ENV_SCRIPT = [
  "POLLS=0",
  'pgrep() { POLLS=$((POLLS + 1)); [ "$POLLS" -le "$RUNNING_POLLS" ]; }',
  "sleep() { :; }",
  'mv() { echo "$POLLS" >> "$MOVE_LOG"; command mv "$@"; }',
  'record_launch() { echo "$1" >> "$LAUNCH_LOG"; }',
].join("\n");

async function runReplace(runningPolls: number) {
  const dir = await mkdtemp(join(tmpdir(), "update-wait-"));
  const appPath = bashPath(join(dir, "Applications", "Coolto.app"));
  const staging = bashPath(join(dir, "staging"));
  for (const [bundle, content] of [[appPath, "old"], [`${staging}/Coolto.app`, "new"]] as const) {
    await mkdir(join(bundle, "Contents"), { recursive: true });
    await writeFile(join(bundle, "Contents", "Info.plist"), content);
  }
  const files = { env: join(dir, "env.sh"), moves: join(dir, "moves.log"), launches: join(dir, "launches.log") };
  await writeFile(files.env, BASH_ENV_SCRIPT);
  await writeFile(files.moves, "");
  await writeFile(files.launches, "");
  const { script, scriptPath } = buildReplaceScript({
    appPath, exePath: `${appPath}/Contents/MacOS/Coolto`, stagingDir: staging,
    appName: "Coolto.app", zipName: "update.zip", launchCommand: "record_launch",
  });
  await writeFile(scriptPath, script, { mode: 0o755 });
  const exitCode = await execFileAsync(POSIX_BASH!, [bashPath(scriptPath)], {
    timeout: 60_000,
    env: {
      ...process.env, BASH_ENV: bashPath(files.env), RUNNING_POLLS: String(runningPolls),
      MOVE_LOG: bashPath(files.moves), LAUNCH_LOG: bashPath(files.launches),
    },
  }).then(() => 0, (error: { code?: number }) => error.code ?? -1);
  const lines = async (path: string) => (await readFile(path, "utf8")).split("\n").filter(Boolean);
  const result = {
    exitCode,
    installed: await readFile(join(appPath, "Contents", "Info.plist"), "utf8"),
    staged: await readFile(join(staging, "Coolto.app", "Contents", "Info.plist"), "utf8").catch(() => null),
    movedAtPolls: await lines(files.moves),
    launches: (await lines(files.launches)).length,
    log: (await readFile(join(staging, "replace.log"), "utf8").catch(() => "")).trim(),
  };
  await rm(dir, { recursive: true, force: true, maxRetries: 5 });
  return result;
}

test("the bundle is swapped only after the app has exited, however long the draft prompt takes", requiresBash, async () => {
  const result = await runReplace(45);
  assert.deepEqual(result.movedAtPolls, ["46", "46"], "both moves happen after the last running poll");
  assert.equal(result.installed, "new");
  assert.equal(result.log, "ok");
  assert.equal(result.launches, 1);
});

test("an app that never exits is left untouched and the update stays staged", requiresBash, async () => {
  const result = await runReplace(1_000_000);
  assert.deepEqual(result.movedAtPolls, []);
  assert.equal(result.installed, "old");
  assert.equal(result.staged, "new");
  assert.notEqual(result.exitCode, 0);
  assert.equal(result.log, "still-running");
});

test("a cancelled install stops the waiting script before it touches the bundle", requiresBash, async () => {
  const dir = await mkdtemp(join(tmpdir(), "update-cancel-"));
  const appPath = bashPath(join(dir, "Applications", "Coolto.app"));
  const staging = bashPath(join(dir, "staging"));
  const env = { BASH_ENV: process.env.BASH_ENV, RUNNING: process.env.RUNNING, PATH: process.env.PATH };
  // Git's bin\bash.exe only starts usr\bin\bash.exe: run that one so kill() reaches it.
  const bash = POSIX_BASH!.replace(/\\Git\\bin\\/u, "\\Git\\usr\\bin\\");
  const running = join(dir, "running");
  try {
    for (const bundle of [appPath, `${staging}/Coolto.app`]) await mkdir(join(bundle, "Contents"), { recursive: true });
    // The app counts as running while the marker file exists.
    await writeFile(join(dir, "env.sh"), 'pgrep() { [ -e "$RUNNING" ]; }\nsleep() { command sleep 0.05; }\n');
    await writeFile(running, "");
    process.env.BASH_ENV = bashPath(join(dir, "env.sh"));
    process.env.RUNNING = bashPath(running);
    process.env.PATH = `${dirname(bash)}${delimiter}${env.PATH ?? ""}`;
    const cancel = await dispatchReplaceScript({
      appPath, exePath: `${appPath}/Contents/MacOS/Coolto`, stagingDir: staging,
      appName: "Coolto.app", zipName: "update.zip", launchCommand: ":", bash,
    });
    await new Promise((resolve) => setTimeout(resolve, 600));
    cancel();
    await new Promise((resolve) => setTimeout(resolve, 300));
    await rm(running); // the user quits much later, without installing
    await new Promise((resolve) => setTimeout(resolve, 800));
    await assert.rejects(readFile(join(staging, "replace.log")), "the script is gone, not just waiting");
    await readFile(join(staging, "replace.sh"));
  } finally {
    for (const [key, value] of Object.entries(env)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
    await rm(dir, { recursive: true, force: true, maxRetries: 5 });
  }
});
