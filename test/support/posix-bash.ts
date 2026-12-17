import { existsSync } from "node:fs";
import { join } from "node:path";

/**
 * bash for running the macOS update script in tests: /bin/bash, or Git Bash on
 * Windows (its bin\bash.exe puts /usr/bin on PATH for mv/rm/mkdir).
 */
export const POSIX_BASH: string | undefined = process.platform === "win32"
  ? [
      join(process.env.ProgramFiles ?? "C:\\Program Files", "Git", "bin", "bash.exe"),
      join(process.env.ProgramFiles ?? "C:\\Program Files", "Git", "usr", "bin", "bash.exe"),
    ].find((path) => existsSync(path))
  : ["/bin/bash"].find((path) => existsSync(path));

export const requiresBash = {
  skip: POSIX_BASH ? false : "requires bash (Git Bash on Windows)",
};

/** Forward-slash path that both macOS bash and Git Bash accept. */
export function bashPath(path: string): string {
  return path.replace(/\\/gu, "/");
}
