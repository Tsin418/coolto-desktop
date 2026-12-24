import { execFile } from "node:child_process";
import { join } from "node:path";

/**
 * Puts the file itself on the clipboard, as copying it in Explorer or Finder does, so that it can be
 * pasted into a mail. Electron has no call for that. The path goes as data, never as part of a command.
 */
export function fileCopyCommand(
  path: string, platform: NodeJS.Platform, env: NodeJS.ProcessEnv,
): { file: string; args: string[]; env: NodeJS.ProcessEnv } | undefined {
  if (platform === "win32") {
    return {
      file: join(env.SystemRoot ?? "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe"),
      args: ["-NoProfile", "-NonInteractive", "-Command", "Set-Clipboard -LiteralPath $env:COOLTO_COPY_FILE -ErrorAction Stop"],
      env: { ...env, COOLTO_COPY_FILE: path },
    };
  }
  if (platform !== "darwin") return undefined;
  return {
    file: "/usr/bin/osascript",
    args: ["-e", "on run argv", "-e", "set the clipboard to (POSIX file (item 1 of argv))", "-e", "end run", path],
    env,
  };
}

export function copyFileToClipboard(path: string): Promise<void> {
  const command = fileCopyCommand(path, process.platform, process.env);
  const failed = new Error("没能复制文件，请在文件夹里把它拖进邮件");
  if (!command) return Promise.reject(failed);
  return new Promise((done, fail) => {
    execFile(command.file, command.args, { env: command.env, timeout: 15_000, windowsHide: true },
      (error) => (error ? fail(failed) : done()));
  });
}
