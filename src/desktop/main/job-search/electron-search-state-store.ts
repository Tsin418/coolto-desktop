import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { app, safeStorage } from "electron";

import type { SavedSearchState, SearchStateStore } from "../../../job-search/search-state.js";
import { localScopeDigest, localScopeKey, requireScopedEnvelope } from "../../../privacy/local-scope.js";
import { renameWithRetry } from "../atomic-rename.js";
import { writeFileDurably } from "../sync/durable-file-write.js";

let writes: Promise<unknown> = Promise.resolve();

/** Settles when what was being written is on the disk. A clear or a restore waits for it. */
export function searchStateWritten(): Promise<unknown> { return writes; }

/** Followed companies and the last search say what someone is looking for, so the file is encrypted. */
export class ElectronSearchStateStore implements SearchStateStore {
  readonly #path: string;
  #unreadable = false;

  public constructor(private readonly apiBaseUrl: string, private readonly ownerId: string) {
    this.#path = join(app.getPath("userData"), "job-search", localScopeKey(apiBaseUrl, ownerId), "state.coolto");
  }

  /** The file was there and did not open. */
  public get unreadable(): boolean { return this.#unreadable; }

  public async read(): Promise<unknown> {
    const encrypted = await readFile(this.#path).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return undefined;
      throw error;
    });
    if (!encrypted) return undefined;
    if (!safeStorage.isEncryptionAvailable()) throw new Error("系统安全存储不可用，读不出关注的公司");
    try {
      const state = requireScopedEnvelope(JSON.parse(safeStorage.decryptString(encrypted)), this.apiBaseUrl, this.ownerId);
      // One written by a later Coolto reads as empty, so it is kept like a damaged one.
      if ((state as { version?: unknown } | null)?.version !== 1) throw new Error("unknown version");
      return state;
    } catch {
      // Searching has to work without it. The file itself is kept, see `write`.
      this.#unreadable = true;
      return undefined;
    }
  }

  public write(state: SavedSearchState): Promise<void> {
    const written = writes.then(() => this.#write(state));
    writes = written.catch(() => undefined);
    return written;
  }

  async #write(state: SavedSearchState): Promise<void> {
    if (!safeStorage.isEncryptionAvailable()) throw new Error("系统安全存储不可用，存不下关注的公司");
    if (this.#unreadable) await renameWithRetry(this.#path, join(dirname(this.#path), `state.unreadable-${Date.now()}.coolto`));
    this.#unreadable = false;
    await writeFileDurably(this.#path, safeStorage.encryptString(JSON.stringify({
      scopeDigest: localScopeDigest(this.apiBaseUrl, this.ownerId), ownerId: this.ownerId, value: state,
    })));
  }
}
