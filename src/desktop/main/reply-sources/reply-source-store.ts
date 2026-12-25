/** Who wrote to which application: addresses and subjects, so they only reach the disk encrypted. */
import { readFile } from "node:fs/promises";

import { requireScopedEnvelope, scopedEnvelope } from "../../../privacy/local-scope.js";
import type { ReplySource } from "../../../reply/reply-source.js";
import type { ReplySourceEntry } from "../../shared/types/reply-sources.js";
import { writeFileDurably } from "../sync/durable-file-write.js";

export const MAX_REPLY_SOURCES = 100;

export interface ReplySourceCipher {
  isEncryptionAvailable(): boolean;
  encryptString(value: string): Uint8Array;
  decryptString(value: Buffer): string;
}

export interface ReplySourceFile {
  path: string;
  apiBaseUrl: string;
  ownerId: string;
  cipher: ReplySourceCipher;
  /** False once the data was cleared or closed: nothing may be written back. */
  isOpen(): boolean;
}

export function parseApplicationKey(value: unknown): string {
  if (typeof value !== "string" || !value || value.length > 240) throw new Error("applicationId 无效");
  return value;
}

export function parseReplySource(value: unknown): ReplySource {
  const { to, subject, noReply } = (value ?? {}) as Partial<Record<keyof ReplySource, unknown>>;
  if (typeof to !== "string" || to.length > 320 || (to && !/^[^\s<>,;]+@[^\s<>,;]+$/u.test(to)) ||
      typeof subject !== "string" || subject.length > 140 || typeof noReply !== "boolean") {
    throw new Error("回信信息不合法");
  }
  return { to, subject, noReply };
}

/** Entries that do not read are left out, so one bad one does not hold back the others. */
export function parseReplyEntries(value: unknown): ReplySourceEntry[] {
  if (!Array.isArray(value) || value.length > 1_000) throw new Error("回信信息不合法");
  return value.flatMap((entry): ReplySourceEntry[] => {
    try {
      const [id, source] = entry as unknown[];
      return [[parseApplicationKey(id), parseReplySource(source)]];
    } catch { return []; }
  });
}

export class ReplySourceStore {
  #last: Promise<unknown> = Promise.resolve();

  public constructor(private readonly file: ReplySourceFile) {}

  public get(applicationId: string): Promise<ReplySource | undefined> {
    return this.#inTurn(async () => (await this.#read()).find(([id]) => id === applicationId)?.[1]);
  }

  public remember(applicationId: string, source: ReplySource): Promise<void> {
    return this.#inTurn(async () => this.#write(
      [[applicationId, source], ...(await this.#read()).filter(([id]) => id !== applicationId)],
    ));
  }

  /** Older than anything saved here, so these go behind and never replace. */
  public adopt(entries: ReplySourceEntry[]): Promise<void> {
    return this.#inTurn(async () => {
      const kept = await this.#read();
      const known = new Set(kept.map(([id]) => id));
      await this.#write([...kept, ...entries.filter(([id]) => !known.has(id))]);
    });
  }

  /** Resolves to what brings the entry back. */
  public remove(applicationId: string): Promise<() => Promise<void>> {
    return this.#inTurn(async () => {
      const kept = await this.#read();
      const gone = kept.find(([id]) => id === applicationId);
      if (!gone) return async () => undefined;
      await this.#write(kept.filter((entry) => entry !== gone));
      return () => this.remember(...gone);
    });
  }

  public written(): Promise<unknown> {
    return this.#last;
  }

  #inTurn<T>(action: () => Promise<T>): Promise<T> {
    const done = this.#last.then(action);
    this.#last = done.catch(() => undefined);
    return done;
  }

  async #read(): Promise<ReplySourceEntry[]> {
    const { path, apiBaseUrl, ownerId, cipher } = this.file;
    const encrypted = await readFile(path).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return undefined;
      throw error;
    });
    if (!encrypted) return [];
    if (!cipher.isEncryptionAvailable()) throw new Error("系统安全存储不可用，读不了回信地址");
    // One that does not open costs typing an address again and nothing else.
    try {
      return parseReplyEntries(requireScopedEnvelope(JSON.parse(cipher.decryptString(encrypted)), apiBaseUrl, ownerId));
    } catch { return []; }
  }

  async #write(entries: ReplySourceEntry[]): Promise<void> {
    const { path, apiBaseUrl, ownerId, cipher, isOpen } = this.file;
    // Thrown, not skipped: whoever moves old data here must not take it for saved.
    if (!isOpen()) throw new Error("本机数据正在清除或关闭，没有保存");
    if (!cipher.isEncryptionAvailable()) throw new Error("系统安全存储不可用，存不下回信地址");
    const kept = entries.slice(0, MAX_REPLY_SOURCES);
    await writeFileDurably(path, cipher.encryptString(JSON.stringify(scopedEnvelope(apiBaseUrl, ownerId, kept))));
  }
}
