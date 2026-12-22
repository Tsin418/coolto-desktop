import type { WorkspaceProblem } from "../../shared/types/data-recovery.js";

const CODES: Record<string, WorkspaceProblem> = {
  EBUSY: "busy", ENOSPC: "disk_full", EDQUOT: "disk_full",
  EPERM: "no_access", EACCES: "no_access", EROFS: "no_access",
};

const MESSAGES: ReadonlyArray<readonly [RegExp, WorkspaceProblem]> = [
  [/系统安全存储不可用|安全存储不可用|encryption is not available/iu, "secure_storage"],
  // What Electron, the lost key check and AES-GCM say when data and key do not belong together.
  [/decrypting the ciphertext|密钥|unable to authenticate data/iu, "key"],
  [/本机身份文件已损坏/u, "identity"],
  [/database is locked|database table is locked/iu, "busy"],
  [/database or disk is full/iu, "disk_full"],
  [/unable to open database file|readonly database/iu, "no_access"],
  [/not a database|disk image is malformed|本地同步|no such column|no such table/iu, "database"],
];

export function workspaceProblem(error: unknown): WorkspaceProblem {
  for (let current = error, depth = 0; current && depth < 4; depth += 1) {
    const code = (current as NodeJS.ErrnoException).code;
    if (code && CODES[code]) return CODES[code];
    const message = current instanceof Error ? current.message : String(current);
    const known = MESSAGES.find(([pattern]) => pattern.test(message));
    if (known) return known[1];
    current = current instanceof Error ? current.cause : undefined;
  }
  return "unknown";
}

/** The data is fine and opens once the cause is gone: moving it away would only confuse. */
export function opensAgainLater(problem: WorkspaceProblem): boolean {
  return problem === "secure_storage" || problem === "busy" || problem === "disk_full" || problem === "no_access";
}
