import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

/** The product names of the installer and of the local package. */
const NAMES = ["Coolto", "Coolto Local"];

/**
 * As soon as an Electron app asks for notifications, it points the Start menu shortcut of its
 * product name at itself. A package that is only being checked would leave a dead shortcut there,
 * also in place of the one of an installed Coolto. Returns a function that puts back what was there.
 */
export async function keepStartMenuShortcut(appData = process.platform === "win32" ? process.env.APPDATA : undefined) {
  if (!appData) return async () => undefined;
  const paths = NAMES.map((name) => join(appData, "Microsoft", "Windows", "Start Menu", "Programs", `${name}.lnk`));
  const read = (path) => readFile(path).catch((error) => { if (error.code === "ENOENT") return undefined; throw error; });
  const before = await Promise.all(paths.map(read));
  return async () => {
    for (const [index, path] of paths.entries()) {
      const [was, now] = [before[index], await read(path)];
      if (!was) { if (now) await rm(path); }
      else if (!now?.equals(was)) await writeFile(path, was);
    }
  };
}
