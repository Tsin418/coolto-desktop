#!/usr/bin/env node
/**
 * Packs the plain desktop build as an unpacked app in dist-electron/local, without Rust, the
 * encrypted main bundle or an installer, so that contributors can try a packaged app:
 *   npm run package:win:local   (Windows)
 *   npm run package:mac:local   (macOS)
 * The result is not a release: verify-release-hardening rejects it, it says so in its log, and
 * it does not update itself. Its data is kept apart from an installed Coolto ("Coolto Local").
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { readdir, rm } from "node:fs/promises";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const system = process.argv[2];
const host = { win: "win32", mac: "darwin" }[system];
if (!host) throw new Error("Usage: package-local <win|mac>");
if (process.platform !== host) throw new Error(`package:${system}:local runs on ${host}, this is ${process.platform}`);
if (existsSync(join(root, "out", "main", "index.bin"))) {
  throw new Error("out/main holds a protected bundle; run `npm run desktop:build` first");
}

// Its own folder, and always a fresh one: a file left by an earlier build would be tested too.
const output = join("dist-electron", "local");
await rm(join(root, output), { recursive: true, force: true });
const cli = join(root, "node_modules", "electron-builder", "cli.js");
const result = spawnSync(process.execPath, [
  cli, `--${system}`, "dir", `--${process.arch}`, "--publish", "never",
  `-c.directories.output=${output}`,
  // Electron is already installed for development, and every native package ships prebuilt files.
  "-c.electronDist=node_modules/electron/dist",
  "-c.npmRebuild=false",
  // LOCAL_PACKAGE_NAME in src/desktop/main/app-identity.ts: a profile apart from an installed Coolto.
  "-c.extraMetadata.productName=Coolto Local",
  // The product name of the .exe names the Start menu shortcut Electron makes as soon as it starts:
  // with "Coolto" there, this package would take over the shortcut of an installed Coolto.
  ...(system === "win" ? ["-c.productName=Coolto Local", "-c.win.executableName=Coolto"] : []),
  // A native module left from an earlier hardened build does not belong to this package.
  `-c.${system}.extraResources=[]`,
], { cwd: root, stdio: "inherit" });
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);

const folder = (await readdir(join(root, output), { withFileTypes: true }))
  .find((entry) => entry.isDirectory() && /^(?:win|mac)/u.test(entry.name));
if (!folder) throw new Error(`electron-builder left no app in ${output}`);
const app = join(output, folder.name, ...(system === "mac" ? ["Coolto.app"] : []));
console.log(`\nUnprotected local package: ${app}`);
console.log(`Check its features: npm run verify:packaged -- ${app} --unprotected`);
