#!/usr/bin/env node
/**
 * Installs the real installer the way a user does, uses the app, updates it and removes it:
 * a higher version over a closed app, over a running one, and from the app's own menu. After
 * each step the data must be the same, and Windows must show one Coolto, not two.
 *
 *   node scripts/package-next-version.mjs          first: the same build as a higher version
 *   node scripts/verify-upgrade.mjs [--shots <folder>] [--keychain <file>]
 *
 * It uses the places an installed Coolto uses, its data folder too. It refuses to start where
 * a Coolto is installed or has data: run it on a build machine (package-check.yml).
 */
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

import { writeFixtures } from "./support/packaged-fixtures.mjs";
import { startMockModel } from "./support/packaged-mock-model.mjs";
import { nextVersion } from "./support/release-version.mjs";
import { macSystem } from "./support/upgrade/mac.mjs";
import { runChecks } from "./support/upgrade/report.mjs";
import { upgradeSteps } from "./support/upgrade/steps.mjs";
import { windowsSystem } from "./support/upgrade/windows.mjs";

const { values: options } = parseArgs({ options: { shots: { type: "string" }, keychain: { type: "string" } } });
const root = resolve(import.meta.dirname, "..");
const release = join(root, "dist-electron");
const shots = resolve(options.shots ?? join(release, "upgrade-check"));
const { name, version } = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
const versions = { old: version, next: nextVersion(version) };
await rm(shots, { recursive: true, force: true });
await mkdir(shots, { recursive: true });
const work = await mkdtemp(join(tmpdir(), "coolto-upgrade-"));
const note = (text) => console.log(`    ${text}`);
const system = { win32: windowsSystem, darwin: macSystem }[process.platform]?.({ release, versions, name, shots, work, note, keychain: options.keychain });
if (!system) throw new Error(`There is no installer for ${process.platform}`);

const run = { work, model: await startMockModel(), files: await writeFixtures(work) };
const passed = await runChecks(run, shots, (check) => upgradeSteps(run, system, versions, check));
await run.model.close();
await rm(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }).catch(() => undefined);
if (!passed) process.exitCode = 1;
