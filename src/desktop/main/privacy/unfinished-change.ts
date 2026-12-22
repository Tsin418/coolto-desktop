import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { UnfinishedChangeKind } from "../../shared/types/data-recovery.js";

/**
 * A crash in the middle of a restore or of "clear local data" leaves a part of the data behind.
 * The note exists only while one of them runs, so finding it at a start means that it never ended.
 */
export class UnfinishedChange {
  readonly #file: string;

  public constructor(userData: string) {
    this.#file = join(userData, "unfinished-change.json");
  }

  /** An `action` that fails reports that itself; only one that never ends keeps the note. */
  public async during<T>(kind: UnfinishedChangeKind, action: () => Promise<T>): Promise<T> {
    await writeFile(this.#file, JSON.stringify({ kind })).catch(() => undefined);
    try { return await action(); } finally { await this.dismiss(); }
  }

  public async read(): Promise<UnfinishedChangeKind | null> {
    try {
      const { kind } = JSON.parse(await readFile(this.#file, "utf8")) as { kind?: unknown };
      return kind === "restore" || kind === "clear" ? kind : null;
    } catch {
      return null;
    }
  }

  public async dismiss(): Promise<void> {
    await rm(this.#file, { force: true, maxRetries: 3 }).catch(() => undefined);
  }
}
