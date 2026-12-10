import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { safeStorage } from "electron";

import { renameWithRetry } from "../atomic-rename.js";

// Two concurrent first opens must not each mint a key: only one survives the
// rename, and anything encrypted with the other would be unreadable later.
const inFlight = new Map<string, Promise<Buffer>>();

export class SyncKeyStore {
  readonly #path: string;

  public constructor(private readonly directory: string) {
    this.#path = join(directory, "payload-key.coolto");
  }

  public loadOrCreate(): Promise<Buffer> {
    const pending = inFlight.get(this.#path);
    if (pending) return pending;
    const next = this.#loadOrCreate().finally(() => inFlight.delete(this.#path));
    inFlight.set(this.#path, next);
    return next;
  }

  async #loadOrCreate(): Promise<Buffer> {
    requireEncryption();
    try {
      const encrypted = await readFile(this.#path);
      const decoded = Buffer.from(
        safeStorage.decryptString(encrypted),
        "base64",
      );
      if (decoded.length !== 32) throw new Error("同步存储密钥长度无效");
      return decoded;
    } catch (error: unknown) {
      if (!isMissingFileError(error)) throw error;
    }

    const key = randomBytes(32);
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const temporary = `${this.#path}.${randomUUID()}.tmp`;
    const encrypted = safeStorage.encryptString(key.toString("base64"));
    try {
      await writeFile(temporary, encrypted, { mode: 0o600 });
      await renameWithRetry(temporary, this.#path);
    } catch (error: unknown) {
      await rm(temporary, { force: true });
      throw error;
    }
    return key;
  }
}

function requireEncryption(): void {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error("系统安全存储不可用，拒绝打开本地同步数据库");
  }
}

function isMissingFileError(error: unknown): boolean {
  return (
    error instanceof Error &&
    "code" in error &&
    (error as NodeJS.ErrnoException).code === "ENOENT"
  );
}
