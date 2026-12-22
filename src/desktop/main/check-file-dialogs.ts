import { readdirSync, statSync } from "node:fs";
import { basename, extname, isAbsolute, join } from "node:path";

interface FileDialogOptions {
  defaultPath?: string;
  filters?: readonly { extensions: readonly string[] }[];
}
type AppSwitches = { commandLine: { hasSwitch(name: string): boolean } };

/**
 * A file dialog belongs to the system, so scripts/verify-packaged-features.mjs cannot answer it in
 * the packaged app. It names a folder instead: files are saved there and opened from there.
 *
 * Only together with a profile of its own and an open debugging port. Whoever can start Coolto with
 * those already controls everything this app can do, so this opens no new way in.
 */
export function answerFileDialogsForChecks(
  app: AppSwitches, dialog: object, env: NodeJS.ProcessEnv = process.env,
): boolean {
  const folder = env.COOLTO_CHECK_DIALOG_FOLDER;
  if (!folder || !isAbsolute(folder)) return false;
  if (!["user-data-dir", "remote-debugging-port"].every((name) => app.commandLine.hasSwitch(name))) return false;
  Object.assign(dialog, {
    // Called with or without a window in front of the options.
    showSaveDialog: async (...args: unknown[]) => ({
      canceled: false, filePath: join(folder, basename((args.at(-1) as FileDialogOptions).defaultPath ?? "file")),
    }),
    showOpenDialog: async (...args: unknown[]) => {
      const path = newestFile(folder, args.at(-1) as FileDialogOptions);
      return path ? { canceled: false, filePaths: [path] } : { canceled: true, filePaths: [] };
    },
  });
  return true;
}

function newestFile(folder: string, { filters }: FileDialogOptions): string | undefined {
  const wanted = filters?.flatMap((filter) => filter.extensions.map((name) => `.${name}`)) ?? [];
  return readdirSync(folder)
    .filter((name) => wanted.includes(extname(name).toLowerCase()))
    .map((name) => ({ path: join(folder, name), time: statSync(join(folder, name)).mtimeMs }))
    .sort((left, right) => right.time - left.time)[0]?.path;
}
