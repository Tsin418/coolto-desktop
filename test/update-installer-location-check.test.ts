import assert from "node:assert/strict";
import { access, chmod, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import {
  assertAppLocationWritable,
  dispatchReplaceScript,
} from "../src/desktop/main/update/update-installer.js";

const unwritableFolders = {
  skip: process.platform === "win32" || process.getuid?.() === 0
    ? "directory write permission is not enforced here"
    : false,
};

test("install is refused before the app quits when the bundle folder cannot be written", unwritableFolders, async () => {
  const dir = await mkdtemp(join(tmpdir(), "update-location-"));
  const readOnlyFolder = join(dir, "Volumes", "Coolto");
  const staging = join(dir, "staging");
  try {
    await mkdir(join(readOnlyFolder, "Coolto.app", "Contents", "MacOS"), { recursive: true });
    await mkdir(staging, { recursive: true });
    await chmod(readOnlyFolder, 0o555);
    const appPath = join(readOnlyFolder, "Coolto.app");
    await assert.rejects(assertAppLocationWritable(appPath), { code: "EACCES" });
    await assert.rejects(dispatchReplaceScript({
      appPath,
      exePath: join(appPath, "Contents", "MacOS", "Coolto"),
      stagingDir: staging,
      appName: "Coolto.app",
      zipName: "update.zip",
      launchCommand: "true",
    }));
    await assert.rejects(access(join(staging, "replace.sh")), "no replace script is dispatched");
  } finally {
    await chmod(readOnlyFolder, 0o755).catch(() => undefined);
    await rm(dir, { recursive: true, force: true });
  }
});

test("install is refused without dispatching a script when the bundle folder is gone", async () => {
  const dir = await mkdtemp(join(tmpdir(), "update-location-"));
  const staging = join(dir, "staging");
  try {
    await mkdir(staging, { recursive: true });
    const appPath = join(dir, "missing", "Coolto.app");
    await assert.rejects(dispatchReplaceScript({
      appPath,
      exePath: join(appPath, "Contents", "MacOS", "Coolto"),
      stagingDir: staging,
      appName: "Coolto.app",
      zipName: "update.zip",
      launchCommand: "true",
    }), { code: "ENOENT" });
    await assert.rejects(access(join(staging, "replace.sh")), "no replace script is dispatched");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a writable bundle folder passes the location check", async () => {
  const dir = await mkdtemp(join(tmpdir(), "update-location-"));
  try {
    await mkdir(join(dir, "Applications", "Coolto.app"), { recursive: true });
    await assertAppLocationWritable(join(dir, "Applications", "Coolto.app"));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
