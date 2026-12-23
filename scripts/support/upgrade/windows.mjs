import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { access, mkdir, readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { installationProblems, installedProblem, leftoverProblems, windowsState } from "./windows-state.mjs";

const INSTALLER_LIMIT_MS = 240_000;

/** Where an installed Coolto lives; `chosen` stands for a folder the user picks, as people name them. */
function realPlaces(name) {
  return {
    data: join(process.env.APPDATA, name),
    downloads: join(process.env.LOCALAPPDATA, `${name}-updater`),
    suggested: join(process.env.LOCALAPPDATA, "Programs", "Coolto"),
    chosen: join(process.env.USERPROFILE, "Coolto 安装 check"),
  };
}

/** Installs, updates and removes the real installers. Only for a computer without Coolto. */
export function windowsSystem({ release, versions, name, shots, ask = windowsState, places = realPlaces(name) }) {
  const builds = { old: release, next: join(release, "next") };
  const installer = (which) => join(builds[which], `Coolto-${versions[which]}-x64.exe`);
  const { data, downloads, chosen, suggested } = places;
  let folder = chosen;
  // coolto:// links that a package only being checked registered before this one was installed.
  let foreignLinks = "";

  return {
    data,
    appPath: () => folder,
    updateFolder: builds.next,
    canReplaceRunning: true,

    async refuse() {
      const state = ask();
      const problem = installedProblem(state);
      if (problem) throw new Error(problem);
      await assertPacked(["old", "next"].map(installer));
      foreignLinks = state.links;
      for (const path of [data, chosen, suggested]) {
        if (await exists(path)) throw new Error(`${path} exists. This check removes Coolto's own folders, so it did not start.`);
      }
    },

    /** `place`: "chosen" or "suggested" for a first installation; without it the installer has to find the old one. */
    async install(which, place) {
      if (place) folder = place === "chosen" ? chosen : suggested;
      // /D must be the last argument and must not be quoted, even with spaces.
      await setup(installer(which), ["/S", ...(place === "chosen" ? [`/D=${chosen}`] : [])]);
      await this.verify(which);
    },

    async verify(which) {
      const state = ask();
      if (state.links === foreignLinks) state.links = "";
      const problems = installationProblems(state, { version: versions[which], folder });
      problems.push(...await fileProblems(folder, join(builds[which], "win-unpacked")));
      if (problems.length) throw new Error(problems.join("\n"));
    },

    /** The app has quit and started the installer, which starts the new version when it is done. */
    async finishUpdate(which) {
      const deadline = Date.now() + INSTALLER_LIMIT_MS;
      let started;
      while (!started) {
        if (Date.now() > deadline) throw new Error(`The new version did not start by itself within ${INSTALLER_LIMIT_MS / 1000}s`);
        await sleep(2_000);
        started = ask().running.find((item) => item.line.includes("--updated") && !item.line.includes("--type="));
      }
      if (started.path.toLowerCase() !== join(folder, "Coolto.exe").toLowerCase()) throw new Error(`The update started ${started.path}`);
      await sleep(5_000);
      if (!ask().running.some((item) => item.pid === started.pid)) throw new Error("The new version started and ended again");
      spawnSync("taskkill.exe", ["/PID", String(started.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
      await sleep(2_000);
      await this.verify(which);
    },

    /** Runs what Windows runs for "Uninstall", and waits: it goes on in a copy of itself. */
    async uninstall() {
      const [entry] = ask().entries;
      const [, file, options] = /^"([^"]+)"\s*(.*)$/u.exec(entry.uninstall) ?? [];
      if (!file) throw new Error(`Windows cannot run the uninstaller: ${entry.uninstall}`);
      await setup(file, options.split(/\s+/u));
      const deadline = Date.now() + 60_000;
      for (;;) {
        const folders = [];
        for (const path of [folder, downloads]) if (await exists(path)) folders.push(path);
        const problems = leftoverProblems(ask(), folders);
        if (!problems.length) return;
        if (Date.now() > deadline) throw new Error(problems.join("\n"));
        await sleep(1_000);
      }
    },
  };

  async function setup(file, options) {
    const child = spawn(file, options, { argv0: `"${file}"`, stdio: "ignore", windowsVerbatimArguments: true });
    const code = await Promise.race([
      new Promise((done, fail) => { child.once("exit", done); child.once("error", fail); }),
      sleep(INSTALLER_LIMIT_MS, "timeout", { ref: false }),
    ]);
    if (code === 0) return;
    const picture = join(shots, "installer-problem.png");
    await mkdir(shots, { recursive: true });
    photograph(picture);
    child.kill();
    throw new Error(code === "timeout"
      ? `${file} did not finish within ${INSTALLER_LIMIT_MS / 1000}s. It may be waiting for an answer: see ${picture}`
      : `${file} ended with code ${code}: see ${picture}`);
  }
}

/** The whole screen: a silent installer still shows its errors in a window. */
function photograph(path) {
  spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
    "Add-Type -AssemblyName System.Windows.Forms, System.Drawing;"
    + "$area = [Windows.Forms.SystemInformation]::VirtualScreen; $bitmap = New-Object Drawing.Bitmap $area.Width, $area.Height;"
    + "[Drawing.Graphics]::FromImage($bitmap).CopyFromScreen($area.Location, [Drawing.Point]::Empty, $area.Size);"
    + "$bitmap.Save($env:COOLTO_SHOT)"], { env: { ...process.env, COOLTO_SHOT: path }, stdio: "ignore", windowsHide: true, timeout: 30_000 });
}

export async function exists(path) {
  return access(path).then(() => true, () => false);
}

/** The installed files must be those of the package: none missing, none left over from the version before. */
async function fileProblems(folder, packed) {
  const [wanted, found] = await Promise.all([packed, folder].map(sizes));
  const problems = [];
  const own = /^(?:Uninstall Coolto\.exe|uninstallerIcon\.ico)$/u;
  for (const [path, size] of wanted) if (found.get(path) !== size) problems.push(`${path} ${found.has(path) ? "is another file" : "is missing"}`);
  for (const path of found.keys()) if (!wanted.has(path) && !own.test(path)) problems.push(`${path} is left over`);
  for (const path of ["Coolto.exe", join("resources", "app.asar")]) {
    if (!problems.length && await digest(join(folder, path)) !== await digest(join(packed, path))) problems.push(`${path} is another file`);
  }
  return problems.length > 12 ? [...problems.slice(0, 12), `and ${problems.length - 12} more files`] : problems;
}

async function sizes(folder) {
  const files = (await readdir(folder, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));
  return new Map(await Promise.all(files.map(async (path) => [path.slice(folder.length + 1), (await stat(path)).size])));
}

async function digest(path) {
  return createHash("sha256").update(await readFile(path)).digest("hex");
}

/** Both versions have to be built before the check starts. */
export async function assertPacked(files) {
  const missing = [];
  for (const file of files) if (!await exists(file)) missing.push(file);
  if (missing.length) throw new Error(`Not built yet: ${missing.join(", ")}. Run the packaging command, then node scripts/package-next-version.mjs`);
}

export async function countFiles(folder) {
  return (await readdir(folder, { recursive: true }).catch(() => [])).length;
}
