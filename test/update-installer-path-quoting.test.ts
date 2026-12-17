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

test("replace script keeps an install path with an apostrophe as one bash word", () => {
  const appPath = "/Users/amy/Amy's Apps/Coolto.app";
  const { script } = buildReplaceScript({
    appPath,
    exePath: `${appPath}/Contents/MacOS/Coolto`,
    stagingDir: "/Users/amy/Library/Application Support/Coolto/update-staging/1.2.0",
    appName: "Coolto.app",
    zipName: "update.zip",
    launchCommand: "echo",
  });
  assert.ok(script.includes(`APP='/Users/amy/Amy'\\''s Apps/Coolto.app'`), script);
  assert.ok(script.includes(`pgrep -f '[/]Users/amy/Amy'\\''s Apps/Coolto\\.app/`), script);
});

test("replace script swaps and relaunches a bundle under apostrophe, space and CJK folders", requiresBash, async () => {
  const dir = await mkdtemp(join(tmpdir(), "update-quoting-"));
  try {
    const appPath = bashPath(join(dir, "Amy's Apps 应用", "Coolto.app"));
    const staging = bashPath(join(dir, "Application Support", "Coolto's 更新", "1.2.0"));
    await mkdir(join(appPath, "Contents"), { recursive: true });
    await writeFile(join(appPath, "Contents", "Info.plist"), "old");
    await mkdir(join(staging, "Coolto.app", "Contents"), { recursive: true });
    await writeFile(join(staging, "Coolto.app", "Contents", "Info.plist"), "new");
    await writeFile(join(staging, "update.zip"), "zip");
    const launchLog = bashPath(join(dir, "launches.log"));
    const bashEnv = bashPath(join(dir, "env.sh"));
    await writeFile(bashEnv, 'record_launch() { printf "%s\\n" "$1" >> "$LAUNCH_LOG"; }\n');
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
    await execFileAsync(POSIX_BASH!, [bashPath(scriptPath)], {
      env: { ...process.env, BASH_ENV: bashEnv, LAUNCH_LOG: launchLog },
    });

    assert.equal(await readFile(join(appPath, "Contents", "Info.plist"), "utf8"), "new");
    assert.equal((await readFile(join(staging, "replace.log"), "utf8")).trim(), "ok");
    assert.deepEqual(
      (await readFile(launchLog, "utf8")).split("\n").filter(Boolean),
      [appPath],
    );
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 5 });
  }
});
