import { randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, rm, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { app, safeStorage } from "electron";

import type { AgentEvidenceStore, AgentEvidenceV1 } from "../../../agent-task/evidence-types.js";
import { localScopeDigest, localScopeKey, requireScopedEnvelope } from "../../../privacy/local-scope.js";
import { uuidV7 } from "../../../agent-task/uuid-v7.js";
import { renameAgentFile } from "./atomic-agent-file.js";

export class ElectronAgentEvidenceStore implements AgentEvidenceStore {
  readonly #directory: string;
  public constructor(
    private readonly apiBaseUrl: string,
    private readonly ownerId: string,
  ) {
    this.#directory = join(app.getPath("userData"), "agent-evidence", localScopeKey(apiBaseUrl, ownerId));
  }

  public async save(input: Omit<AgentEvidenceV1, "version" | "id" | "ownerId">): Promise<AgentEvidenceV1> {
    ensureEncryption();
    const evidence: AgentEvidenceV1 = {
      version: 1, id: uuidV7(), ownerId: this.ownerId, ...structuredClone(input),
    };
    await mkdir(this.#directory, { recursive: true, mode: 0o700 });
    const destination = this.#path(evidence.id);
    const temporary = `${destination}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporary, safeStorage.encryptString(JSON.stringify({
        scopeDigest: localScopeDigest(this.apiBaseUrl, this.ownerId),
        ownerId: this.ownerId,
        value: evidence,
      })), { mode: 0o600, flush: true });
      await renameAgentFile(temporary, destination);
    } catch (error) {
      await unlink(temporary).catch(() => undefined);
      throw error;
    }
    return evidence;
  }

  public async read(evidenceId: string): Promise<AgentEvidenceV1 | undefined> {
    assertId(evidenceId);
    ensureEncryption();
    const path = this.#path(evidenceId);
    const bytes = await readFile(path).catch((error) => isMissing(error) ? undefined : Promise.reject(error));
    // Unreadable content (power-loss stub, foreign key, corrupt JSON) is the same as missing.
    const evidence = bytes && this.#decode(bytes);
    if (!evidence) return undefined;
    if (Date.parse(evidence.expiresAt) <= Date.now()) {
      await unlink(path).catch(() => undefined);
      return undefined;
    }
    return structuredClone(evidence);
  }

  /** Startup sweep. One bad file must never abort it: that would stop the account loading. */
  public async clearExpired(now = Date.now()): Promise<number> {
    ensureEncryption();
    let cleared = 0;
    for (const filename of await readdir(this.#directory).catch((error) => isMissing(error) ? [] : Promise.reject(error))) {
      if (!filename.endsWith(".coolto")) continue;
      const path = join(this.#directory, filename);
      // Locked or vanished (EBUSY/EPERM/ENOENT): leave it for the next sweep.
      const bytes = await readFile(path).catch(() => undefined);
      if (!bytes) continue;
      // Content this key cannot read never becomes readable again: drop it with the expired.
      const evidence = this.#decode(bytes);
      if (!evidence || Date.parse(evidence.expiresAt) <= now) {
        await unlink(path).catch(() => undefined);
        cleared += 1;
      }
    }
    return cleared;
  }

  public async clearTask(taskId: string): Promise<void> {
    for (const filename of await readdir(this.#directory).catch(() => [])) {
      if (!filename.endsWith(".coolto")) continue;
      const path = join(this.#directory, filename);
      const bytes = await readFile(path).catch(() => undefined);
      if (bytes && this.#decode(bytes)?.taskId === taskId) await unlink(path).catch(() => undefined);
    }
  }

  public clearAll(): Promise<void> {
    return rm(this.#directory, { recursive: true, force: true, maxRetries: 5 });
  }

  #path(id: string): string { return join(this.#directory, `${id}.coolto`); }

  #decode(bytes: Buffer): AgentEvidenceV1 | undefined {
    try {
      const parsed = JSON.parse(safeStorage.decryptString(bytes)) as unknown;
      const evidence = requireScopedEnvelope<AgentEvidenceV1>(parsed, this.apiBaseUrl, this.ownerId);
      return isEvidence(evidence) && evidence.ownerId === this.ownerId ? evidence : undefined;
    } catch {
      return undefined;
    }
  }
}

function ensureEncryption(): void {
  if (!safeStorage.isEncryptionAvailable()) throw new Error("系统安全存储不可用，拒绝保存 Agent evidence");
}
function assertId(value: string): void {
  if (!/^[0-9a-f-]{36}$/u.test(value)) throw new Error("Evidence ID 无效");
}
function isEvidence(value: unknown): value is AgentEvidenceV1 {
  if (!value || typeof value !== "object") return false;
  const record = value as Partial<AgentEvidenceV1>;
  return record.version === 1 && typeof record.id === "string" &&
    typeof record.ownerId === "string" && typeof record.expiresAt === "string";
}
function isMissing(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && "code" in error &&
    (error as { code?: string }).code === "ENOENT");
}
