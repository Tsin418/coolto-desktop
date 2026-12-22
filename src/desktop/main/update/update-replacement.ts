import { basename, join } from "node:path";

import {
  dispatchReplaceScript,
  findAppBundleInStaging,
  locateAppBundle,
} from "./update-installer.js";
import type { ElectronUpdateServiceOptions } from "./update-types.js";

/**
 * macOS: hands the staged version to the replace script, which swaps the bundle once
 * the app has exited. Returns a function that calls the replacement off.
 */
export async function startReplacement(
  options: ElectronUpdateServiceOptions,
  version: string,
): Promise<() => void> {
  const stagingDir = join(options.stagingRoot, version);
  const bundle = await findAppBundleInStaging(stagingDir);
  if (!bundle) throw new Error("更新文件不完整，请重试。");
  const exePath = options.exePath();
  return (options.replaceApp ?? dispatchReplaceScript)({
    appPath: locateAppBundle(exePath),
    exePath,
    stagingDir,
    appName: basename(bundle),
    zipName: "update.zip",
    ...(options.launchCommand ? { launchCommand: options.launchCommand } : {}),
  });
}
