import { readdir, unlink } from "node:fs/promises";
import { join } from "node:path";

/** Same 750 ms budget as `renameWithRetry` in atomic-rename.ts, so delete survives what save survives. */
const UNLINK_RETRY_DELAYS_MS = [50, 200, 500] as const;
/** Windows AV scanners / indexers briefly hold files open without FILE_SHARE_DELETE. */
const TRANSIENT_UNLINK_CODES = new Set(["EBUSY", "EPERM", "EACCES"]);

export const CONVERSATION_DELETE_FAILED = "对话暂时无法删除，请稍后重试";

function errorCode(error: unknown): string | undefined {
  if (!error || typeof error !== "object" || !("code" in error)) return undefined;
  const code = Reflect.get(error, "code");
  return typeof code === "string" ? code : undefined;
}

function deleteFailed(code: string | undefined): Error {
  return Object.assign(new Error(CONVERSATION_DELETE_FAILED), code ? { code } : {});
}

/**
 * Removes one conversation file, retrying transient locks. Returns false when the
 * file was already gone. Node's fs errors embed the absolute path, and this error
 * reaches the renderer over IPC, so a lasting failure is reported without it.
 */
export async function unlinkConversationFile(path: string): Promise<boolean> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      await unlink(path);
      return true;
    } catch (error: unknown) {
      const code = errorCode(error);
      if (code === "ENOENT") return false;
      if (!code || !TRANSIENT_UNLINK_CODES.has(code) || attempt >= UNLINK_RETRY_DELAYS_MS.length) {
        throw deleteFailed(code);
      }
      await new Promise((resolve) => setTimeout(resolve, UNLINK_RETRY_DELAYS_MS[attempt]));
    }
  }
}

async function listDirectory(directory: string): Promise<string[]> {
  try {
    return await readdir(directory);
  } catch (error: unknown) {
    if (errorCode(error) === "ENOENT") return [];
    throw deleteFailed(errorCode(error));
  }
}

/**
 * Deletes `<id>.coolto` without decrypting it, so a damaged file can still be removed.
 * Temporary files left by an interrupted save (`<id>.coolto.<uuid>.tmp`) hold the same
 * conversation text and go first: if one stays locked the conversation is kept and the
 * user can retry. The caller must have validated `conversationId`.
 * Returns false when the conversation file did not exist.
 */
export async function removeConversationFiles(
  directory: string,
  conversationId: string,
): Promise<boolean> {
  const filename = `${conversationId}.coolto`;
  for (const name of await listDirectory(directory)) {
    if (name.startsWith(`${filename}.`) && name.endsWith(".tmp")) {
      await unlinkConversationFile(join(directory, name));
    }
  }
  return unlinkConversationFile(join(directory, filename));
}
