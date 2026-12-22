import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { safeStorage } from "electron";

import { isBlankFile, writeFileDurably } from "./durable-file-write.js";

const LOST_KEY =
  "本机数据库的密钥文件缺失或已损坏，已保存的内容暂时无法读取。数据没有被改动，请从备份恢复 Coolto 数据文件夹中的 payload-key.coolto 后重新启动；没有备份时，可把其中的 sync 文件夹移到别处，Coolto 会以空仓库启动。";

// Two concurrent first opens must not each mint a key: only one survives the
// rename, and anything encrypted with the other would be unreadable later.
const inFlight = new Map<string, Promise<Buffer>>();

export class SyncKeyStore {
  readonly #path: string;

  public constructor(directory: string) {
    this.#path = join(directory, "payload-key.coolto");
  }

  /**
   * `holdsEncryptedRows` tells whether the database beside the key already has content. A
   * lost key is then reported instead of replaced: a new one could never read those rows,
   * while the original, put back from a backup, still can.
   */
  public loadOrCreate(holdsEncryptedRows: () => boolean = () => false): Promise<Buffer> {
    const pending = inFlight.get(this.#path);
    if (pending) return pending;
    const next = this.#loadOrCreate(holdsEncryptedRows).finally(() => inFlight.delete(this.#path));
    inFlight.set(this.#path, next);
    return next;
  }

  async #loadOrCreate(holdsEncryptedRows: () => boolean): Promise<Buffer> {
    requireEncryption();
    const encrypted = await readFile(this.#path).catch((error: unknown) => {
      if (isMissingFileError(error)) return undefined;
      throw error;
    });
    if (encrypted && !isBlankFile(encrypted)) {
      const decoded = Buffer.from(
        safeStorage.decryptString(encrypted),
        "base64",
      );
      if (decoded.length !== 32) throw new Error("同步存储密钥长度无效");
      return decoded;
    }
    if (holdsEncryptedRows()) throw new Error(LOST_KEY);

    const key = randomBytes(32);
    await writeFileDurably(this.#path, safeStorage.encryptString(key.toString("base64")));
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
