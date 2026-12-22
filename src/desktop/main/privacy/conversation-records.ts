import { mkdir, readdir } from "node:fs/promises";
import { join } from "node:path";

import { app, safeStorage } from "electron";

import { assertNoAmbiguousLegacyDirectory, scopedDirectories } from "../../../privacy/local-scope.js";
import {
  readConversationFile, readListedConversationFile, serializeConversationChange, writeConversationFile,
} from "../conversation-file.js";
import { assertConversationId, decryptConversation, type StoredConversation } from "../conversation-record.js";
import { idsWithContent, isLostFile } from "../lost-file.js";

const EXTENSION = ".coolto";

/** Whole conversation records for the export and the restore; the chat uses ConversationStore. */
export class ConversationRecords {
  readonly #paths: { directory: string; legacyDirectory: string };

  public constructor(private readonly apiBaseUrl: string, private readonly ownerId: string) {
    this.#paths = scopedDirectories(app.getPath("userData"), "conversations", apiBaseUrl, ownerId);
  }

  public async ids(): Promise<Set<string>> {
    await assertNoAmbiguousLegacyDirectory(this.#paths.legacyDirectory, this.#paths.directory);
    await mkdir(this.#paths.directory, { recursive: true, mode: 0o700 });
    return new Set((await readdir(this.#paths.directory))
      .filter((name) => name.endsWith(EXTENSION)).map((name) => name.slice(0, -EXTENSION.length)));
  }

  /** Every readable conversation, newest first, and how many files could not be read. */
  public async all(): Promise<{ records: StoredConversation[]; unreadable: number }> {
    const ids = [...await this.ids()];
    const read = await Promise.all(ids.map((id) =>
      readListedConversationFile(this.#path(id), this.apiBaseUrl, this.ownerId)));
    const records = read.filter((record): record is StoredConversation => record !== undefined)
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
    return { records, unreadable: ids.length - records.length };
  }

  /** Every id with a file, except the ones whose content is lost: a backup may fill those. */
  public async keptIds(): Promise<Set<string>> {
    return idsWithContent(await this.ids(), (id) => this.#isLost(this.#path(id)));
  }

  /** Never replaces a conversation that is already here. */
  public add(record: StoredConversation): Promise<void> {
    assertConversationId(record.id);
    const path = this.#path(record.id);
    return serializeConversationChange(path, async () => {
      if (!await this.#isLost(path) && await readConversationFile(path, this.apiBaseUrl, this.ownerId)) return;
      await writeConversationFile(path, record, this.apiBaseUrl, this.ownerId);
    });
  }

  async #isLost(path: string): Promise<boolean> {
    return safeStorage.isEncryptionAvailable() && isLostFile(path, decryptConversation);
  }

  #path(id: string): string {
    return join(this.#paths.directory, `${id}${EXTENSION}`);
  }
}
