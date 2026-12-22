import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { app, safeStorage } from "electron";

import type { AgentHarnessStateV1 } from "../../../agent-task/agent-harness-state.js";
import { AgentHarnessStateUnreadableError } from "../../../agent-task/agent-harness-state-unreadable.js";
import type { AgentHarnessStatePersistence } from "../../../agent-task/agent-harness-state-repository.js";
import { normalizeAgentHarnessStateV1 } from "../../../agent-task/normalize-agent-harness-state.js";
import {
  localScopeDigest,
  localScopeKey,
  requireScopedEnvelope,
} from "../../../privacy/local-scope.js";
import { renameAgentFile } from "./atomic-agent-file.js";
import { recordLocalDiagnostic } from "../../../diagnostics/local-event-log.js";

export class ElectronAgentHarnessPersistence implements AgentHarnessStatePersistence {
  readonly #directory: string;
  readonly #path: string;
  #reportedUnreadable = false;
  public constructor(
    private readonly apiBaseUrl: string,
    private readonly ownerId: string,
  ) {
    this.#directory = join(app.getPath("userData"), "agent-harness", localScopeKey(apiBaseUrl, ownerId));
    this.#path = join(this.#directory, "state.coolto");
  }

  /**
   * A missing file is a new account. A file that exists but cannot be read (zero-filled
   * after a power cut, or a changed Keychain/DPAPI key) is left on disk and refused with a
   * path-free error, so the repository never initializes and can never overwrite it.
   */
  public async load(): Promise<AgentHarnessStateV1 | undefined> {
    ensureEncryption(); // no secure storage: nothing local is readable, surface it as is
    try {
      const parsed = JSON.parse(safeStorage.decryptString(await readFile(this.#path))) as unknown;
      const state = requireScopedEnvelope<AgentHarnessStateV1>(parsed, this.apiBaseUrl, this.ownerId);
      return normalizeAgentHarnessStateV1(state);
    } catch (error: unknown) {
      if (isMissing(error)) return undefined;
      const unreadable = new AgentHarnessStateUnreadableError(unreadableReason(error));
      if (!this.#reportedUnreadable) {
        this.#reportedUnreadable = true; // every harness read retries; report it once
        recordLocalDiagnostic({
          action: "app_start", phase: "failure",
          detail: { stage: "agent_harness_unreadable", reason: unreadable.reason },
        });
      }
      throw unreadable;
    }
  }

  public async save(state: AgentHarnessStateV1): Promise<void> {
    if (state.ownerId !== this.ownerId) throw new Error("Agent Harness owner 不匹配");
    ensureEncryption();
    await mkdir(this.#directory, { recursive: true, mode: 0o700 });
    const temporary = `${this.#path}.${randomUUID()}.tmp`;
    const encrypted = safeStorage.encryptString(JSON.stringify({
      scopeDigest: localScopeDigest(this.apiBaseUrl, this.ownerId),
      ownerId: this.ownerId,
      value: state,
    }));
    try {
      // flush: fsync before the rename, so a power cut is far less likely to leave a
      // zero-filled state.coolto behind (NTFS/APFS can keep the rename but not the data).
      await writeFile(temporary, encrypted, { mode: 0o600, flush: true });
      await renameAgentFile(temporary, this.#path);
    } catch (error) {
      await unlink(temporary).catch(() => undefined);
      throw error;
    }
  }

  public async setAside(): Promise<void> {
    await renameAgentFile(this.#path, join(this.#directory, `state.unreadable-${Date.now()}.coolto`));
  }

  public async clear(): Promise<void> {
    await rm(this.#directory, { recursive: true, force: true, maxRetries: 5 });
  }
}

function ensureEncryption(): void {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error("系统安全存储不可用，拒绝保存 Agent Harness 状态");
  }
}

function unreadableReason(error: unknown): string {
  if (error instanceof SyntaxError) return "invalid_json";
  const code = error && typeof error === "object" ? Reflect.get(error, "code") : undefined;
  if (typeof code === "string") return code;
  return error instanceof Error && /decrypt/iu.test(error.message) ? "decrypt_failed" : "invalid_record";
}

function isMissing(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && "code" in error &&
    (error as { code?: string }).code === "ENOENT");
}
