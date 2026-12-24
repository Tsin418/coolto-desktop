/** The installed and the packaged packages of the app, for packaged-runtime-modules.mjs. */
import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { basename, dirname, join, relative, sep } from "node:path";

const LICENCE = /^(?:licen[cs]e|notice|copying)[\w-]*(?:\.(?:md|markdown|txt))?$/iu;
export const readJson = async (path) => JSON.parse(await readFile(path, "utf8"));

/** The folder Node would load `name` from, for code in `from`; never one outside `top`. */
export function packageFolder(name, from, top) {
  for (let folder = from; ; folder = dirname(folder)) {
    const candidate = join(folder, "node_modules", name);
    if (existsSync(join(candidate, "package.json"))) return candidate;
    if (folder === top || folder === dirname(folder)) return undefined;
  }
}

/**
 * The packages `names` need, as their folders found from `top`. `canvas` is the platform part of
 * the native canvas package, which npm only lists as optional; the parts for other processors belong
 * to other apps, also where the machine that builds has them. Any other dependency that may be
 * absent is followed when it is there.
 */
export async function closure(top, names, canvas) {
  const found = new Map();
  const missing = [];
  const queue = names.map((name) => [name, top, true]);
  while (queue.length) {
    const [name, from, needed] = queue.shift();
    const folder = packageFolder(name, from, top);
    if (!folder) {
      if (needed) missing.push(`${name} (needed by ${relative(top, from).split(sep).join("/") || "the app"})`);
      continue;
    }
    if (found.has(folder)) continue;
    const manifest = await readJson(join(folder, "package.json"));
    found.set(folder, manifest);
    for (const dependency of Object.keys(manifest.dependencies ?? {})) {
      // npm also lists an optional dependency here; those are decided below.
      if (!manifest.optionalDependencies?.[dependency]) queue.push([dependency, folder, true]);
    }
    for (const dependency of Object.keys(manifest.peerDependencies ?? {})) {
      if (!manifest.peerDependenciesMeta?.[dependency]?.optional) queue.push([dependency, folder, false]);
    }
    for (const dependency of Object.keys(manifest.optionalDependencies ?? {})) {
      const isOwnCanvas = dependency === `@napi-rs/canvas-${canvas}`;
      if (canvas && !isOwnCanvas && dependency.startsWith("@napi-rs/canvas-")) continue;
      queue.push([dependency, folder, isOwnCanvas]);
    }
  }
  return { packages: found, missing };
}

/**
 * The licence text of every installed dependency has to travel with the app, also of those whose
 * code the build takes into its bundles. Packages move around in the archive, so they are matched
 * by name and version. A package without such a file states its licence in its package.json.
 */
export async function missingLicences(tree, root, canvas) {
  const shipped = new Map();
  for (const file of await filesBelow(join(tree, "node_modules"))) {
    if (!file.endsWith(`${sep}package.json`)) continue;
    const { name, version } = await readJson(file);
    // A package.json of a subfolder, without a name, is no package.
    if (!name) continue;
    const id = `${name}@${version}`;
    shipped.set(id, [...shipped.get(id) ?? [], ...await licenceTexts(dirname(file))]);
  }
  const manifest = await readJson(join(root, "package.json"));
  const installed = await closure(root, Object.keys(manifest.dependencies), canvas);
  const missing = [...installed.missing];
  for (const [folder, { name, version }] of installed.packages) {
    const id = `${name}@${version}`;
    const there = shipped.get(id);
    if (!there) missing.push(`${id}: no package.json with its licence`);
    else {
      for (const text of await licenceTexts(folder)) {
        if (!there.includes(text)) missing.push(`${id}: ${text}`);
      }
    }
  }
  return missing;
}

/** The licence files of a package and of what it vendors, without its nested packages. */
async function licenceTexts(folder) {
  return (await filesBelow(folder, "node_modules"))
    .filter((file) => LICENCE.test(basename(file)))
    .map((file) => relative(folder, file).split(sep).join("/"));
}

export async function filesBelow(path, skip) {
  const entries = await readdir(path, { withFileTypes: true }).catch((error) => {
    if (error.code === "ENOTDIR") return undefined;
    if (error.code === "ENOENT") return [];
    throw error;
  });
  if (!entries) return [path];
  const below = entries.filter((entry) => entry.name !== skip);
  return (await Promise.all(below.map((entry) => filesBelow(join(path, entry.name), skip)))).flat();
}
