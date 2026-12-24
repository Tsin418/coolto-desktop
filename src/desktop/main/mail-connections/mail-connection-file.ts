import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { app, safeStorage } from "electron";
import { localScopeKey, requireScopedEnvelope, scopedEnvelope } from "../../../privacy/local-scope.js";
import type { MailConnectionView } from "../../shared/types.js";
import { renameAgentFile } from "../agent-task/atomic-agent-file.js";
import { keepAside } from "./keep-aside.js";

export interface StoredConnection extends Omit<MailConnectionView, "needsReconnect"> {
  refreshToken: string;
  /** The OAuth client the token was issued to. Missing in files from before clients could change. */
  clientId?: string;
  /** The provider refused the refresh token for good. */
  expired?: boolean;
}

/** What the interface may know: no token, and whether the mailbox needs a new sign-in. */
export function toView(value: StoredConnection, currentClientId: string | undefined): MailConnectionView {
  const { refreshToken: _secret, clientId, expired, ...view } = structuredClone(value);
  const replaced = Boolean(clientId && currentClientId && clientId !== currentClientId);
  return { ...view, needsReconnect: Boolean(expired) || replaced };
}

/** The bytes are there but this OS key cannot open them. */
export const UNREADABLE = Symbol("unreadable");

/** The account's encrypted connection list, refresh tokens included. */
export class MailConnectionFile {
  readonly #directory: string;
  readonly #path: string;
  #connections: StoredConnection[] | undefined;
  #unreadable = false;

  public constructor(private readonly apiBaseUrl: string, private readonly ownerId: string) {
    this.#directory = join(app.getPath("userData"), "mail-connections", localScopeKey(apiBaseUrl, ownerId));
    this.#path = join(this.#directory, "connections.coolto");
  }

  /**
   * UNREADABLE follows a Keychain reset, a restored Windows profile or power loss mid-write.
   * It is not cached, so access that comes back is picked up. A locked file or missing
   * encryption still throws: the saved connections are not lost then.
   */
  public async read(): Promise<StoredConnection[] | typeof UNREADABLE> {
    if (this.#connections) return this.#connections;
    ensureEncryption();
    let bytes: Buffer;
    try {
      bytes = await readFile(this.#path);
    } catch (error) {
      if (!isMissing(error)) throw error;
      return this.#connections ??= [];
    }
    try {
      const values = requireScopedEnvelope<StoredConnection[]>(
        JSON.parse(safeStorage.decryptString(bytes)), this.apiBaseUrl, this.ownerId,
      );
      return this.#connections ??= Array.isArray(values) && values.every(isConnection) ? values : [];
    } catch {
      this.#unreadable = true;
      return this.#connections ?? UNREADABLE;
    }
  }

  public async save(values: StoredConnection[]): Promise<void> {
    ensureEncryption();
    await mkdir(this.#directory, { recursive: true, mode: 0o700 });
    const temporary = `${this.#path}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporary, safeStorage.encryptString(JSON.stringify(
        scopedEnvelope(this.apiBaseUrl, this.ownerId, values),
      )), { mode: 0o600, flush: true });
      if (this.#unreadable && !this.#connections) await keepAside(this.#path);
      await renameAgentFile(temporary, this.#path);
    } catch (error) {
      await unlink(temporary).catch(() => undefined);
      throw error;
    }
    this.#connections = structuredClone(values);
  }

  public async clear(): Promise<void> {
    this.#connections = [];
    await rm(this.#directory, { recursive: true, force: true, maxRetries: 5 });
  }
}

function ensureEncryption(): void {
  if (!safeStorage.isEncryptionAvailable()) throw new Error("系统安全存储不可用，拒绝保存邮箱连接");
}

function isConnection(value: unknown): value is StoredConnection {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<StoredConnection>;
  return typeof item.id === "string" && ["gmail", "outlook"].includes(item.provider ?? "") &&
    typeof item.accountEmail === "string" && typeof item.refreshToken === "string" &&
    Array.isArray(item.scopes) && typeof item.connectedAt === "string";
}

function isMissing(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && "code" in error &&
    (error as { code?: string }).code === "ENOENT");
}
