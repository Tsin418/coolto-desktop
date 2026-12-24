import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";

import { app, safeStorage } from "electron";

import { localScopeDigest, localScopeKey, requireScopedEnvelope } from "../../../../privacy/local-scope.js";
import { writeFileDurably } from "../../sync/durable-file-write.js";
import type { MailboxStore, SavedMailboxes } from "./mailbox-state.js";

let writes: Promise<unknown> = Promise.resolve();

/** Settles when what was being written is on the disk. A clear or a restore waits for it. */
export function mailboxesWritten(): Promise<unknown> { return writes; }

/**
 * Mailboxes with their authorization codes, and the mails found in them, encrypted with the key of the
 * system. The file is separate from the Gmail and Outlook sign-ins, whose older readers know no other kind.
 */
export class ElectronMailboxStore implements MailboxStore {
  readonly #path: string;

  /** `isOpen` turns false when a clear begins: what still runs must not write the data back. */
  public constructor(private readonly apiBaseUrl: string, private readonly ownerId: string, private readonly isOpen: () => boolean) {
    this.#path = join(app.getPath("userData"), "mail-connections", localScopeKey(apiBaseUrl, ownerId), "mailboxes.coolto");
  }

  public async read(): Promise<unknown> {
    const encrypted = await readFile(this.#path).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return undefined;
      throw error;
    });
    if (!encrypted) return undefined;
    ensureEncryption();
    // Another key of the system cannot open it: the user connects the mailbox again.
    try { return requireScopedEnvelope(JSON.parse(safeStorage.decryptString(encrypted)), this.apiBaseUrl, this.ownerId); }
    catch { return undefined; }
  }

  public write(state: SavedMailboxes): Promise<void> {
    const empty = state.mailboxes.length === 0;
    if (!empty) ensureEncryption();
    const content = empty ? null : safeStorage.encryptString(JSON.stringify({
      scopeDigest: localScopeDigest(this.apiBaseUrl, this.ownerId), ownerId: this.ownerId, value: state,
    }));
    const written = writes.then(async () => {
      if (!this.isOpen()) return;
      if (content) await writeFileDurably(this.#path, content);
      else await rm(this.#path, { force: true, maxRetries: 5 });
    });
    writes = written.catch(() => undefined);
    return written;
  }
}

function ensureEncryption(): void {
  if (!safeStorage.isEncryptionAvailable()) throw new Error("系统安全存储不可用，拒绝保存邮箱连接");
}
