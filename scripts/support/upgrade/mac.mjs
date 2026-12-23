import { spawn } from "node:child_process";
import { lstat, mkdir, readlink, rm } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { codeHash, command, quarantineMark, safeStorageItem } from "./mac-tools.mjs";
import { assertPacked } from "./windows.mjs";

const APP = "/Applications/Coolto.app";
const UPDATE_LIMIT_MS = 120_000;

/** Installs from the disk image, updates and removes the app the way a Mac user does. */
export function macSystem({ release, versions, name, work, keychain, note }) {
  const image = join(release, `Coolto-${versions.old}-arm64.dmg`);
  const archive = join(release, "next", `Coolto-${versions.next}-arm64-mac.zip`);
  const data = join(homedir(), "Library", "Application Support", name);
  const packed = { old: join(work, "old", "Coolto.app"), next: join(work, "new", "Coolto.app") };

  return {
    data,
    appPath: () => APP,
    updateFolder: join(release, "next"),
    // Finder refuses to replace an app that is open.
    canReplaceRunning: false,

    async refuse() {
      for (const path of [APP, data]) {
        if (await exists(path)) throw new Error(`${path} exists. This check installs and removes Coolto, so it did not start. Run it on a Mac without Coolto.`);
      }
      await assertPacked([image, archive]);
      if (!keychain) throw new Error("Name a keychain made for this check (--keychain <file>); it is opened with an empty password");
      await this.unpack();
    },

    async unpack() {
      const mount = join(work, "image");
      await Promise.all([mount, join(work, "old"), join(work, "new")].map((path) => mkdir(path, { recursive: true })));
      command("hdiutil", ["attach", image, "-nobrowse", "-readonly", "-mountpoint", mount]);
      try {
        const target = await readlink(join(mount, "Applications")).catch(() => "nothing");
        if (target !== "/Applications") throw new Error(`The disk image offers ${target} instead of the Applications folder to drag the app to`);
        command("ditto", [join(mount, "Coolto.app"), packed.old]);
      } finally {
        command("hdiutil", ["detach", mount, "-force"], { allowFailure: true });
      }
      command("ditto", ["-x", "-k", archive, join(work, "new")]);
      for (const which of ["old", "next"]) command("codesign", ["--verify", "--deep", "--strict", packed[which]]);
    },

    async install(which) {
      await rm(APP, { recursive: true, force: true });
      command("ditto", [packed[which], APP]);
      await this.verify(which);
    },

    async verify(which) {
      const version = command("defaults", ["read", join(APP, "Contents", "Info.plist"), "CFBundleShortVersionString"]).text;
      if (version !== versions[which]) throw new Error(`${APP} is version ${version} instead of ${versions[which]}`);
      command("codesign", ["--verify", "--deep", "--strict", APP]);
    },

    /**
     * After an update macOS asks once for the password of the keychain, because an app without a
     * paid certificate is a new app to it with every build. Nobody can type here, so the check
     * puts its own key there and allows both versions, as "Always Allow" does for one.
     */
    async allowBothVersions(startOnce) {
      await startOnce();
      const item = safeStorageItem(command("security", ["dump-keychain", keychain]).text);
      if (!item) throw new Error(`The app put no "Safe Storage" key into ${keychain}`);
      const hashes = ["old", "next"].map((which) => codeHash(command("codesign", ["-dvvv", packed[which]]).text));
      const names = ["-s", item.service, "-a", item.account];
      command("security", ["delete-generic-password", ...names, keychain]);
      command("security", ["add-generic-password", ...names, "-w", "Y29vbHRvLWNoZWNrLWtleQ==", "-A", keychain]);
      command("security", ["set-generic-password-partition-list", ...names, "-k", "",
        "-S", ["apple-tool:", "apple:", ...hashes.map((hash) => `cdhash:${hash}`)].join(","), keychain]);
      await rm(data, { recursive: true, force: true });
      note(`the key of the data is "${item.service}" in the keychain; macOS asks for the password after every update`);
    },

    /** The app has quit; its script replaces the bundle and opens the new one. */
    async finishUpdate(which) {
      const deadline = Date.now() + UPDATE_LIMIT_MS;
      const running = () => command("pgrep", ["-f", `${APP}/Contents/MacOS/Coolto`], { allowFailure: true }).text;
      for (;;) {
        const version = command("defaults", ["read", join(APP, "Contents", "Info.plist"), "CFBundleShortVersionString"], { allowFailure: true }).text;
        if (version === versions[which] && running()) break;
        if (Date.now() > deadline) throw new Error(`After ${UPDATE_LIMIT_MS / 1000}s ${APP} is version ${version}; running: ${running() || "no"}`);
        await sleep(1_000);
      }
      await sleep(5_000);
      if (!running()) throw new Error("The new version started and ended again");
      command("pkill", ["-TERM", "-f", `${APP}/Contents/MacOS/Coolto`], { allowFailure: true });
      for (let wait = 0; running() && wait < 20; wait += 1) await sleep(500);
      command("pkill", ["-KILL", "-f", APP], { allowFailure: true });
      await this.verify(which);
      const mark = command("xattr", ["-p", "com.apple.quarantine", APP], { allowFailure: true });
      if (mark.status === 0) throw new Error(`The updated app carries the mark of a download, so macOS would refuse to open it: ${mark.text}`);
    },

    /** Said before the reason an app did not start: a question of macOS is in no log. */
    whyNoStart() {
      const waiting = command("pgrep", ["-x", "SecurityAgent"], { allowFailure: true }).status === 0;
      return waiting ? "macOS may be asking for the password of the keychain (SecurityAgent is running), which nobody can answer here.\n" : "";
    },

    async uninstall() {
      await rm(APP, { recursive: true, force: true });
    },

    /** Reports, without judging, what macOS does with the app as a browser downloads it. */
    async downloaded() {
      const app = join(work, "download", "Coolto.app");
      command("ditto", [packed.old, app]);
      command("xattr", ["-w", "com.apple.quarantine", quarantineMark(), app]);
      note(`Gatekeeper on this machine: ${command("spctl", ["--status"], { allowFailure: true }).text}`);
      note(`its verdict on the downloaded app: ${command("spctl", ["--assess", "--type", "execute", "-vv", app], { allowFailure: true }).text.replace(/\n/gu, "; ")}`);
      const opened = spawn("open", ["-n", app, "--args", `--user-data-dir=${join(work, "download-data")}`], { stdio: "ignore" });
      opened.on("error", () => undefined);
      await sleep(12_000);
      const started = command("pgrep", ["-fl", "MacOS/Coolto"], { allowFailure: true }).text;
      note(`opening it with a double click: ${started ? "the app started" : "macOS did not start the app"}`);
      command("pkill", ["-KILL", "-f", "MacOS/Coolto"], { allowFailure: true });
      opened.kill();
    },
  };
}

async function exists(path) {
  return lstat(path).then(() => true, () => false);
}
