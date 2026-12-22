import { randomUUID } from "node:crypto";
import { rename, unlink, writeFile } from "node:fs/promises";

import { unlinkConversationFile } from "../conversation-file-remove.js";

const DRAFT_DELETE_FAILED = "本地简历暂时无法删除，请稍后重试";
const RENAME_RETRY_ATTEMPTS = 5;

export function isMissingFileError(error: unknown): boolean {
  return (
    error instanceof Error &&
    "code" in error &&
    (error as NodeJS.ErrnoException).code === "ENOENT"
  );
}

/** Writes a temporary copy and renames it over the draft; the copy never outlives a failure. */
export async function writeDraftFileAtomically(
  destination: string,
  encoded: Uint8Array,
): Promise<void> {
  const temporary = `${destination}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, encoded, { mode: 0o600, flush: true });
    await retryRename(temporary, destination);
  } catch (error: unknown) {
    // The temporary file holds the full (encrypted) draft; never leave it behind.
    await unlink(temporary).catch(() => undefined);
    throw error;
  }
}

/**
 * Removes one draft file with the same transient-lock retries (Windows AV scanners and
 * indexers) used for conversations. A missing file is not an error; a lasting failure is
 * reported without the absolute path, because this message reaches the renderer.
 */
export async function unlinkDraftFile(path: string): Promise<void> {
  try {
    await unlinkConversationFile(path);
  } catch (error: unknown) {
    const code = error && typeof error === "object" ? Reflect.get(error, "code") : undefined;
    throw Object.assign(new Error(DRAFT_DELETE_FAILED), typeof code === "string" ? { code } : {});
  }
}

async function retryRename(from: string, to: string): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await rename(from, to);
      return;
    } catch (error: unknown) {
      if (attempt >= RENAME_RETRY_ATTEMPTS || !isRetryableRenameError(error)) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 80 * attempt));
    }
  }
}

function isRetryableRenameError(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException).code;
  return code === "EPERM" || code === "EBUSY" || code === "EACCES";
}
