import { realpath } from "node:fs/promises";
import { relative, resolve } from "node:path";

/**
 * True when `realPath` (the realpath of `path`) is exactly where `path` lands
 * once only the links *above* `anchor` are resolved.
 *
 * Ancestors of the app's userData may legitimately be links: an AppData moved
 * to another drive with a junction, a `subst`/mapped drive, a symlinked home.
 * Comparing a path with its own realpath rejected every such install and kept
 * the app from starting. `anchor` itself may be a link (a relocated profile);
 * any link *below* it still fails the check, so a planted link inside userData
 * can never redirect a recursive delete.
 */
export async function resolvesInPlace(
  anchor: string,
  path: string,
  realPath: string,
): Promise<boolean> {
  const anchorReal = await realpath(anchor);
  const expected = resolve(anchorReal, relative(resolve(anchor), resolve(path)));
  return samePath(expected, realPath);
}

export function samePath(left: string, right: string): boolean {
  const values = [resolve(left), resolve(right)];
  // realpath may return a different drive-letter or folder case on Windows.
  return process.platform === "win32"
    ? values[0]!.toLowerCase() === values[1]!.toLowerCase()
    : values[0] === values[1];
}
