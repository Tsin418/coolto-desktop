import { unlink } from "node:fs/promises";

/** Same 50/200/500 ms budget as conversation deletes (desktop/main/conversation-file-remove.ts). */
const RETRY_DELAYS_MS = [50, 200, 500] as const;
/** Windows AV scanners / indexers briefly hold fresh files open without FILE_SHARE_DELETE. */
const TRANSIENT_CODES = new Set(["EBUSY", "EPERM", "EACCES"]);

/** Removes a stored blob, retrying transient locks; a file already gone counts as removed. */
export async function removeDeliveryResumeBlob(path: string): Promise<void> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      await unlink(path);
      return;
    } catch (error: unknown) {
      const code = (error as NodeJS.ErrnoException | null)?.code;
      if (code === "ENOENT") return;
      const delay = RETRY_DELAYS_MS[attempt];
      if (delay === undefined || !code || !TRANSIENT_CODES.has(code)) throw error;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}
