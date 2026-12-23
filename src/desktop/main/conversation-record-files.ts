import { mkdir, readdir, rm } from "node:fs/promises";
import { join } from "node:path";

import { app } from "electron";

import { assertNoAmbiguousLegacyDirectory, scopedDirectories } from "../../privacy/local-scope.js";
import { readConversationFile, readListedConversationFile, serializeConversationChange, writeConversationFile } from "./conversation-file.js";
import { removeConversationFiles } from "./conversation-file-remove.js";
import { assertConversationId, type StoredConversation } from "./conversation-record.js";

/** The saved conversations of one user: one encrypted file each, changed one step at a time. */
export class ConversationRecordFiles {
  public readonly directory: string;
  readonly #ownerId: string;
  readonly #apiBaseUrl: string;
  readonly #legacyDirectory: string;

  public constructor(apiBaseUrl: string, ownerId: string) {
    this.#apiBaseUrl = apiBaseUrl;
    this.#ownerId = ownerId;
    const paths = scopedDirectories(app.getPath("userData"), "conversations", apiBaseUrl, ownerId);
    this.directory = paths.directory;
    this.#legacyDirectory = paths.legacyDirectory;
  }

  /** Every conversation that can be read, in no order. */
  public async list(): Promise<StoredConversation[]> {
    await this.#ensureDirectory();
    const filenames = await readdir(this.directory);
    const records = await Promise.all(
      filenames
        .filter((filename) => filename.endsWith(".coolto"))
        .map((filename) => this.readListed(join(this.directory, filename))),
    );
    return records.filter((record): record is StoredConversation => record !== undefined);
  }

  public readListed(path: string): Promise<StoredConversation | undefined> {
    return readListedConversationFile(path, this.#apiBaseUrl, this.#ownerId);
  }

  public async get(conversationId: string): Promise<StoredConversation> {
    assertConversationId(conversationId);
    const record = await readConversationFile(this.#pathFor(conversationId), this.#apiBaseUrl, this.#ownerId);
    if (!record || record.ownerId !== this.#ownerId) {
      throw new Error("对话不存在或不属于当前用户");
    }
    return record;
  }

  public async write(record: StoredConversation): Promise<void> {
    await this.#ensureDirectory();
    await writeConversationFile(this.#pathFor(record.id), record, this.#apiBaseUrl, this.#ownerId);
  }

  public async change(conversationId: string, change: (record: StoredConversation) => void): Promise<void> {
    await this.edit(conversationId, change);
  }

  public edit(conversationId: string, change: (record: StoredConversation) => void): Promise<StoredConversation> {
    return this.serial(conversationId, async () => {
      const record = await this.get(conversationId);
      change(record);
      await this.write(record);
      return record;
    });
  }

  public serial<T>(conversationId: string, task: () => Promise<T>): Promise<T> {
    assertConversationId(conversationId);
    return serializeConversationChange(this.#pathFor(conversationId), task);
  }

  /** False: there is no such conversation. Nothing is decrypted, so a damaged file can be removed too. */
  public remove(conversationId: string): Promise<boolean> {
    return removeConversationFiles(this.directory, conversationId);
  }

  public async removeAll(): Promise<void> {
    await rm(this.directory, { recursive: true, force: true, maxRetries: 5 });
  }

  #pathFor(conversationId: string): string {
    return join(this.directory, `${conversationId}.coolto`);
  }

  async #ensureDirectory(): Promise<void> {
    await assertNoAmbiguousLegacyDirectory(this.#legacyDirectory, this.directory);
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
  }
}
