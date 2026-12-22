#!/usr/bin/env node
/**
 * npm installs the native packages of the machine it runs on. A Mac release holds an x64 and an
 * arm64 app, so this adds the packages of the other architecture beside them, in the versions
 * that are already installed. Changes node_modules only, not package.json or the lockfile.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

if (process.platform !== "darwin") throw new Error("Mac native packages are installed on macOS only");
const root = resolve(import.meta.dirname, "..");
const missing = [];
for (const name of ["@napi-rs/canvas", "@napi-rs/keyring"]) {
  const manifest = JSON.parse(readFileSync(join(root, "node_modules", name, "package.json"), "utf8"));
  for (const arch of ["x64", "arm64"]) {
    const nativeName = `${name}-darwin-${arch}`;
    const version = manifest.optionalDependencies?.[nativeName];
    if (!version) throw new Error(`${name} ${manifest.version} has no package for darwin ${arch}`);
    if (!existsSync(join(root, "node_modules", nativeName))) missing.push(`${nativeName}@${version}`);
  }
}
if (missing.length) {
  console.log(`Installing ${missing.join(" ")}`);
  const result = spawnSync("npm", ["install", "--no-save", "--force", "--no-audit", "--no-fund", ...missing],
    { cwd: root, stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
for (const arch of ["x64", "arm64"]) {
  const path = join(root, "node_modules", `@napi-rs/canvas-darwin-${arch}`);
  if (!existsSync(path)) throw new Error(`Still missing after the install: ${path}`);
}
