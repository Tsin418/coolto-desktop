import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { app, safeStorage } from "electron";

import {
  normalizeAiProviderConfig,
  readAiProviderFromEnv,
  toAiProviderPublicView,
  type AiProviderConfig,
  type AiProviderPublicView,
} from "../../ai-provider-config.js";
import { renameWithRetry } from "./atomic-rename.js";
import { setAiProviderOverride } from "../../ai-provider-runtime.js";

const UNREADABLE = Symbol("unreadable");

export class ElectronAiProviderStore {
  readonly #path: string;

  public constructor(userData = app.getPath("userData")) {
    this.#path = join(userData, "ai-provider", "config.coolto");
  }

  public async load(): Promise<AiProviderConfig> {
    const stored = await this.#read();
    const config = normalizeAiProviderConfig(stored === UNREADABLE ? {} : stored ?? {}, readAiProviderFromEnv());
    setAiProviderOverride(config);
    return config;
  }

  public async save(input: Partial<AiProviderConfig>): Promise<AiProviderPublicView> {
    // A key that exists but cannot be decrypted now (Keychain access denied, a DPAPI
    // key change) must not be overwritten by the empty default when it is not re-entered.
    const keyEntered = Boolean(input.apiKey?.trim());
    if (!keyEntered && await this.#read() === UNREADABLE) {
      throw new Error("无法读取已保存的 API Key，请重新输入 API Key 后保存");
    }
    const current = await this.load();
    const next = normalizeAiProviderConfig({
      ...(input.baseUrl === undefined ? {} : { baseUrl: input.baseUrl }),
      ...(input.modelId === undefined ? {} : { modelId: input.modelId }),
      apiKey: keyEntered && input.apiKey ? input.apiKey : current.apiKey,
    });
    if (!safeStorage.isEncryptionAvailable()) {
      throw new Error("系统安全存储不可用，拒绝保存 API Key");
    }
    await mkdir(dirname(this.#path), { recursive: true, mode: 0o700 });
    const temporary = `${this.#path}.${randomUUID()}.tmp`;
    await writeFile(
      temporary,
      safeStorage.encryptString(JSON.stringify(next)),
      { mode: 0o600 },
    );
    await renameWithRetry(temporary, this.#path);
    setAiProviderOverride(next);
    return toAiProviderPublicView(next);
  }

  public async publicView(): Promise<AiProviderPublicView> {
    return toAiProviderPublicView(await this.load());
  }

  async #read(): Promise<Partial<AiProviderConfig> | undefined | typeof UNREADABLE> {
    try {
      const raw = safeStorage.decryptString(await readFile(this.#path));
      return JSON.parse(raw) as Partial<AiProviderConfig>;
    } catch (error: unknown) {
      if (error instanceof Error && "code" in error
        && (error as NodeJS.ErrnoException).code === "ENOENT") {
        return undefined;
      }
      return UNREADABLE;
    }
  }
}
