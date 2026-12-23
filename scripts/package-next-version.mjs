#!/usr/bin/env node
/**
 * Packs the build that `npm run package:win` or `package:mac:dmg` just made a second time, with
 * the next version number, into dist-electron/next. scripts/verify-upgrade.mjs installs it over
 * the first one, to prove that an update keeps the user's data. It is never released.
 *
 *   node scripts/package-next-version.mjs [--local]
 *
 * The program files are the same; only the version differs, in package.json, the file properties
 * and the installer. Nothing is compiled again and nothing is compressed, which saves most of
 * the time. --local packs an unprotected folder like package-local.mjs, without an installer.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

import { nextVersion } from "./support/release-version.mjs";

const { values: options } = parseArgs({ options: { local: { type: "boolean" } } });
const root = resolve(import.meta.dirname, "..");
const target = {
  win32: ["--win", options.local ? "dir" : "nsis", "--x64"],
  darwin: ["--mac", options.local ? "dir" : "zip", "--arm64"],
}[process.platform];
if (!target) throw new Error(`There is no installer for ${process.platform}`);
if (existsSync(join(root, "out", "main", "index.bin")) === Boolean(options.local)) {
  throw new Error(options.local
    ? "out/main holds a protected bundle; run `npm run desktop:build` first"
    : "out/main holds no protected bundle; run `npm run package:win` or `npm run package:mac:dmg` first");
}

const { version } = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
const next = nextVersion(version);
const output = join("dist-electron", options.local ? "next-local" : "next");
await rm(join(root, output), { recursive: true, force: true });
const started = Date.now();
const result = spawnSync(process.execPath, [
  join(root, "node_modules", "electron-builder", "cli.js"), ...target, "--publish", "never",
  `-c.directories.output=${output}`,
  `-c.extraMetadata.version=${next}`,
  "-c.compression=store",
  // The first build prepared the native packages.
  "-c.npmRebuild=false",
  ...(options.local ? [
    "-c.electronDist=node_modules/electron/dist",
    "-c.extraMetadata.productName=Coolto Local",
    ...(process.platform === "win32" ? ["-c.productName=Coolto Local", "-c.win.executableName=Coolto"] : []),
    `-c.${process.platform === "win32" ? "win" : "mac"}.extraResources=[]`,
  ] : []),
], { cwd: root, stdio: "inherit" });
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);
console.log(`\nVersion ${next} of the same build is in ${output} (${Math.round((Date.now() - started) / 1000)}s)`);
