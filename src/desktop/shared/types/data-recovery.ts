import type { LocalClearResultView } from "./privacy.js";

/**
 * Why the saved data does not open.
 * `key`: it was encrypted by another account of the computer, or the key is lost.
 * `secure_storage`, `busy`, `disk_full`, `no_access`: the data itself is fine.
 */
export type WorkspaceProblem =
  | "key" | "database" | "identity" | "secure_storage" | "busy" | "disk_full" | "no_access" | "unknown";

export interface WorkspaceCheck {
  problem: WorkspaceProblem | null;
}

/** How many saved items of each kind cannot be read. They stay on the disk and out of every list. */
export type UnreadableKind =
  | "profile" | "experience" | "job" | "resume" | "application" | "applicationDetail"
  | "preference" | "draft" | "conversation" | "originalFile";
export type UnreadableRecords = Partial<Record<UnreadableKind, number>>;

export interface DataRecoveryDesktopApi {
  /** Opens the workspace completely, or says why it does not open. Changes no data. */
  check(): Promise<WorkspaceCheck>;
  unreadable(): Promise<UnreadableRecords>;
  openFolder(): Promise<void>;
  /** Clears local data without opening it first. */
  clear(): Promise<LocalClearResultView>;
}
