import { createHash } from "node:crypto";
import { access, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";

const require = createRequire(import.meta.url);

/** Files each system needs, or "check for updates" finds a version it cannot install. */
const WANTED = {
  win: { feed: "latest.yml", files: [/-x64\.exe$/u] },
  mac: { feed: "latest-mac.yml", files: [/-(?<!arm64-)mac\.zip$/u, /-arm64-mac\.zip$/u, /-x64\.dmg$/u, /-arm64\.dmg$/u] },
};

/**
 * The update feed of one system and everything it names, checked against the feed's own
 * checksums. Returns absolute paths, blockmaps included.
 */
export async function releaseFiles(directory, system, version) {
  const { feed, files: wanted } = WANTED[system];
  const { load } = createRequire(require.resolve("electron-updater"))("js-yaml");
  const info = load(await readFile(join(directory, feed), "utf8"));
  if (info.version !== version) throw new Error(`${feed} is for ${info.version}, package.json says ${version}`);
  const names = info.files.map((file) => file.url);
  for (const pattern of wanted) {
    if (!names.some((name) => pattern.test(name))) throw new Error(`${feed} names no file like ${pattern}: ${names.join(", ")}`);
  }
  const result = [join(directory, feed)];
  for (const { url, sha512 } of info.files) {
    const path = join(directory, url);
    const actual = createHash("sha512").update(await readFile(path)).digest("base64");
    if (actual !== sha512) throw new Error(`${url} does not match the checksum in ${feed}`);
    result.push(path);
    if (await access(`${path}.blockmap`).then(() => true, () => false)) result.push(`${path}.blockmap`);
  }
  return result;
}
