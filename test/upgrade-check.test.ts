import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { APP_USER_MODEL_ID, LOCAL_PACKAGE_NAME } from "../src/desktop/main/app-identity.js";

// scripts/verify-upgrade.mjs runs on build machines only. These are the rules it judges by.
interface Installed {
  entries: { name: string; version: string; publisher: string; uninstall: string }[];
  shortcuts: { place: string; name: string; target: string }[];
  links: string;
  running: { path: string }[];
}
interface WindowsRules {
  installedProblem(state: Installed): string | undefined;
  installationProblems(state: Installed, wanted: { version: string; folder: string }): string[];
  leftoverProblems(state: Installed, folders: string[]): string[];
}
interface MacRules {
  safeStorageItem(dump: string): { service: string; account: string } | undefined;
  codeHash(text: string): string;
  quarantineMark(now?: Date): string;
}
const load = (path: string): Promise<unknown> => import(new URL(path, import.meta.url).href);
const { installationProblems, installedProblem, leftoverProblems } = await load("../scripts/support/upgrade/windows-state.mjs") as WindowsRules;
const { codeHash, quarantineMark, safeStorageItem } = await load("../scripts/support/upgrade/mac-tools.mjs") as MacRules;
const { keepStartMenuShortcut } = await load("../scripts/support/start-menu-shortcut.mjs") as {
  keepStartMenuShortcut(appData?: string): Promise<() => Promise<void>>;
};

const folder = "C:\\Users\\张三\\My Apps\\Coolto";
const wanted = { version: "0.1.28", folder };
const once: Installed = {
  entries: [{ name: "Coolto 0.1.28", version: "0.1.28", publisher: "Coolto", uninstall: `"${folder}\\Uninstall Coolto.exe" /currentuser /S` }],
  shortcuts: [{ place: "desktop", name: "Coolto", target: `${folder}\\Coolto.exe` }, { place: "start menu", name: "Coolto", target: `${folder.toLowerCase()}\\Coolto.exe` }],
  links: `"${folder}\\Coolto.exe" "%1"`, running: [],
};
const none: Installed = { entries: [], shortcuts: [], links: "", running: [] };

test("one entry and one shortcut in each place are right, everything twice or elsewhere is not", () => {
  assert.deepEqual(installationProblems(once, wanted), []);
  assert.match(installationProblems(none, wanted).join("\n"), /0 lines in "Installed apps"[\s\S]*0 shortcuts on the desktop[\s\S]*0 shortcuts on the start menu/u);
  const twice = { ...once, entries: [...once.entries, { ...once.entries[0]!, name: "Coolto 0.1.27", version: "0.1.27", uninstall: "\"C:\\Other\\Uninstall Coolto.exe\" /S" }], shortcuts: [...once.shortcuts, once.shortcuts[0]!] };
  const text = installationProblems(twice, wanted).join("\n");
  for (const part of [/2 lines in "Installed apps"/u, /version 0\.1\.27 instead of 0\.1\.28/u, /uninstaller is not in/u, /2 shortcuts on the desktop/u]) assert.match(text, part);
  assert.match(installationProblems({ ...once, links: "\"C:\\Old\\Coolto.exe\"" }, wanted)[0]!, /coolto:\/\/ links open another program/u);
});

test("the check never starts where a Coolto is installed, and an uninstall leaves nothing", () => {
  assert.equal(installedProblem(none), undefined);
  assert.match(installedProblem(once)!, /already on this computer \(Coolto 0\.1\.28;.*did not start/u);
  assert.match(installedProblem({ ...none, running: [{ path: "D:\\Coolto.exe" }] })!, /is running/u);
  assert.deepEqual(leftoverProblems(none, []), []);
  assert.equal(leftoverProblems(once, [folder]).length, 5);
});

test("the answers of the macOS tools are read", () => {
  const dump = 'keychain: "/a"\nattributes:\n    "acct"<blob>="other"\n    "svce"<blob>="Wi-Fi"\nkeychain: "/a"\nattributes:\n    "acct"<blob>="coolto-local-agent Key"\n    "svce"<blob>="coolto-local-agent Safe Storage"\n';
  assert.deepEqual(safeStorageItem(dump), { service: "coolto-local-agent Safe Storage", account: "coolto-local-agent Key" });
  assert.equal(safeStorageItem("keychain: \"/a\""), undefined);
  assert.equal(codeHash("Identifier=com.coolto.app\nCDHash=0a1b2c\nSignature=adhoc"), "0a1b2c");
  assert.throws(() => codeHash("code object is not signed at all"), /no signature/u);
  assert.match(quarantineMark(new Date(0x65000000 * 1000)), /^0083;65000000;Safari;/u);
});

test("a checked package gives the Start menu shortcut back", async (t) => {
  const appData = await mkdtemp(join(tmpdir(), "coolto-shortcut-"));
  t.after(() => rm(appData, { recursive: true, force: true, maxRetries: 5 }));
  const programs = join(appData, "Microsoft", "Windows", "Start Menu", "Programs");
  const link = join(programs, "Coolto.lnk");
  const local = join(programs, "Coolto Local.lnk");
  await mkdir(programs, { recursive: true });
  const without = await keepStartMenuShortcut(appData);
  await writeFile(link, "the checked package");
  await writeFile(local, "the local package");
  await without();
  await assert.rejects(readFile(link), /ENOENT/u);
  await assert.rejects(readFile(local), /ENOENT/u);
  await writeFile(link, "the installed app");
  const restore = await keepStartMenuShortcut(appData);
  await writeFile(link, "the checked package");
  await restore();
  assert.equal(await readFile(link, "utf8"), "the installed app");
});

test("the local package has a name of its own wherever Windows shows one", async () => {
  // Electron names the shortcut it makes for notifications after the product name of the .exe.
  for (const script of ["package-local", "package-next-version"]) {
    const text = await readFile(`scripts/${script}.mjs`, "utf8");
    assert.ok(text.includes(`"-c.productName=${LOCAL_PACKAGE_NAME}", "-c.win.executableName=Coolto"`), script);
  }
});

test("an uninstall keeps the data and removes what the program itself left", async () => {
  const builder = await readFile("electron-builder.yml", "utf8");
  assert.match(builder, /^ {2}deleteAppDataOnUninstall: false$/mu);
  const script = await readFile("build/installer.nsh", "utf8");
  assert.match(script, /\$\{ifNot\} \$\{isUpdated\}[\s\S]*RMDir \/r "\$LOCALAPPDATA\\\$\{APP_PACKAGE_NAME\}-updater"[\s\S]*DeleteRegKey HKCU "Software\\Classes\\coolto"/u);
  // The start with the computer would point at a program that is gone; its name is the app's id.
  for (const key of ["CurrentVersion\\Run", "StartupApproved\\Run"]) {
    assert.ok(script.includes(`${key}" "${APP_USER_MODEL_ID}"`), key);
  }
  assert.doesNotMatch(script, /\$APPDATA/u);
});
