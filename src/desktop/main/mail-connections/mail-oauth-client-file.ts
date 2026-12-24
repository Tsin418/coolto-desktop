import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";

import { app, safeStorage } from "electron";
import type { ConnectedInboxProvider } from "../../../inbox-signals/inbox-signal-types.js";
import { localScopeKey, requireScopedEnvelope, scopedEnvelope } from "../../../privacy/local-scope.js";
import { writeFileDurably } from "../sync/durable-file-write.js";
import { keepAside } from "./keep-aside.js";
import type { MailOAuthClient } from "./mail-oauth-client.js";

type SavedClients = Partial<Record<ConnectedInboxProvider, MailOAuthClient>>;

/** The OAuth clients entered in Settings, encrypted with the OS key next to the connections. */
export class MailOAuthClientFile {
  readonly #path: string;
  #clients: SavedClients | undefined;
  #unreadable = false;

  public constructor(private readonly apiBaseUrl: string, private readonly ownerId: string) {
    this.#path = join(
      app.getPath("userData"), "mail-connections", localScopeKey(apiBaseUrl, ownerId), "clients.coolto",
    );
  }

  /** A file this OS key cannot open counts as not set up: Settings then asks for the client again. */
  public async read(): Promise<SavedClients> {
    if (this.#clients) return this.#clients;
    try {
      const value = requireScopedEnvelope<SavedClients>(
        JSON.parse(safeStorage.decryptString(await readFile(this.#path))), this.apiBaseUrl, this.ownerId,
      );
      return this.#clients ??= value && typeof value === "object" ? value : {};
    } catch (error) {
      this.#unreadable = (error as NodeJS.ErrnoException).code !== "ENOENT";
      return this.#clients ?? {};
    }
  }

  public async set(provider: ConnectedInboxProvider, client: MailOAuthClient | undefined): Promise<void> {
    const next: SavedClients = { ...await this.read() };
    if (client) next[provider] = client; else delete next[provider];
    const empty = Object.keys(next).length === 0;
    // Before the old file makes way: with nothing to put in its place it stays.
    if (!empty && !safeStorage.isEncryptionAvailable()) throw new Error("系统安全存储不可用，拒绝保存邮箱连接");
    const content = empty ? null : safeStorage.encryptString(JSON.stringify(
      scopedEnvelope(this.apiBaseUrl, this.ownerId, next),
    ));
    if (this.#unreadable && !this.#clients) await keepAside(this.#path);
    if (content) await writeFileDurably(this.#path, content);
    else await rm(this.#path, { force: true, maxRetries: 5 });
    this.#clients = next;
  }

  /** The file goes with the directory the connections are cleared with. */
  public forget(): void { this.#clients = {}; }
}
