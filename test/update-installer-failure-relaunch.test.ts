import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { promisify } from "node:util";

import { buildReplaceScript } from "../src/desktop/main/update/update-installer.js";
import { bashPath, POSIX_BASH, requiresBash } from "./support/posix-bash.js";

const execFileAsync = promisify(execFile);

// Sourced by bash before the script: records relaunches and lets a test make one
// `mv` fail, optionally leaving a partial copy at the destination (cross-volume mv).
const BASH_ENV_SCRIPT = [
  'record_launch() { printf "%s\\n" "$1" >> "$LAUNCH_LOG"; }',
  "mv() {",
  '  if [ -n "${FAIL_MV_FROM:-}" ] && [ "$1" = "$FAIL_MV_FROM" ]; then',
  '    if [ -n "${PARTIAL_AT_DEST:-}" ]; then mkdir -p "$2/Contents"; echo partial > "$2/Contents/Info.plist"; fi',
  "    return 1",
  "  fi",
  '  command mv "$@"',
  "}",
].join("\n");

interface Scenario {
  newAppPresent: boolean;
  failMove?: "app" | "new-app";
  partialAtDestination?: boolean;
}

async function runReplace(scenario: Scenario) {
  const dir = await mkdtemp(join(tmpdir(), "update-relaunch-"));
  const appPath = bashPath(join(dir, "Applications", "Coolto.app"));
  const staging = bashPath(join(dir, "staging"));
  await mkdir(join(appPath, "Contents"), { recursive: true });
  await writeFile(join(appPath, "Contents", "Info.plist"), "old");
  await mkdir(staging, { recursive: true });
  if (scenario.newAppPresent) {
    await mkdir(join(staging, "Coolto.app", "Contents"), { recursive: true });
    await writeFile(join(staging, "Coolto.app", "Contents", "Info.plist"), "new");
  }
  const bashEnv = bashPath(join(dir, "env.sh"));
  const launchLog = bashPath(join(dir, "launches.log"));
  await writeFile(bashEnv, BASH_ENV_SCRIPT);
  await writeFile(launchLog, "");
  const { script, scriptPath } = buildReplaceScript({
    appPath,
    exePath: `${appPath}/Contents/MacOS/Coolto`,
    stagingDir: staging,
    appName: "Coolto.app",
    zipName: "update.zip",
    launchCommand: "record_launch",
  });
  await writeFile(scriptPath, script, { mode: 0o755 });
  const failMoveFrom = scenario.failMove === "app"
    ? appPath
    : scenario.failMove === "new-app" ? `${staging}/Coolto.app` : "";
  const exitCode = await execFileAsync(POSIX_BASH!, [bashPath(scriptPath)], {
    env: {
      ...process.env,
      BASH_ENV: bashEnv,
      LAUNCH_LOG: launchLog,
      FAIL_MV_FROM: failMoveFrom,
      PARTIAL_AT_DEST: scenario.partialAtDestination ? "1" : "",
    },
  }).then(() => 0, (error: { code?: number }) => error.code ?? -1);
  return {
    dir,
    appPath,
    exitCode,
    installed: await readFile(join(appPath, "Contents", "Info.plist"), "utf8").catch(() => null),
    launches: (await readFile(launchLog, "utf8")).split("\n").filter(Boolean),
    log: (await readFile(join(staging, "replace.log"), "utf8").catch(() => "")).trim(),
  };
}

const cases: Array<[string, Scenario, string]> = [
  ["the old bundle cannot be moved (read-only DMG, translocation, non-admin)",
    { newAppPresent: true, failMove: "app" }, "backup-failed"],
  ["the staged bundle is missing", { newAppPresent: false }, "missing-new-app"],
  ["moving the new bundle fails midway and leaves a partial copy",
    { newAppPresent: true, failMove: "new-app", partialAtDestination: true }, "replace-failed"],
];

for (const [label, scenario, expectedLog] of cases) {
  test(`replace script restores and relaunches the old app when ${label}`, requiresBash, async () => {
    const result = await runReplace(scenario);
    try {
      assert.equal(result.log, expectedLog);
      assert.notEqual(result.exitCode, 0, "a failed replacement still exits non-zero");
      assert.equal(result.installed, "old", "the original bundle is back in place");
      assert.deepEqual(result.launches, [result.appPath], "the old app is reopened exactly once");
    } finally {
      await rm(result.dir, { recursive: true, force: true, maxRetries: 5 });
    }
  });
}

test("replace script installs and relaunches the new app once on success", requiresBash, async () => {
  const result = await runReplace({ newAppPresent: true });
  try {
    assert.equal(result.log, "ok");
    assert.equal(result.exitCode, 0);
    assert.equal(result.installed, "new");
    assert.deepEqual(result.launches, [result.appPath]);
  } finally {
    await rm(result.dir, { recursive: true, force: true, maxRetries: 5 });
  }
});
