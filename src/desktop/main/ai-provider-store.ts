import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { app, safeStorage } from "electron";

import {
  mergeAiProviderWithEnv,
  normalizeAiProviderConfig,
  readAiProviderFromEnv,
  toAiProviderPublicView,
  type AiProviderConfig,
  type AiProviderPublicView,
} from "../../ai-provider-config.js";
import { assertAiProviderBaseUrl } from "./ai-provider-base-url.js";
import { renameWithRetry } from "./atomic-rename.js";
import { setAiProviderOverride } from "../../ai-provider-runtime.js";

const UNREADABLE = Symbol("unreadable");
const DIRECTORY = "ai-provider";
const UNREADABLE_KEY_MESSAGE = "无法读取已保存的 API Key，请重新输入 API Key 后保存";

/** The config AI calls use now: the last one read or saved successfully. */
let live: AiProviderConfig | undefined;
/** Bumped by a local clear, so a read that started before it cannot bring the key back. */
let clearGeneration = 0;

function goLive(config: AiProviderConfig | undefined): void {
  live = config;
  setAiProviderOverride(config);
}

/**
 * "Clear local data": forgets the provider config (API key included) in memory, then
 * removes the stored file and any temporary file an interrupted save left next to it.
 */
export async function clearStoredAiProvider(userData = app.getPath("userData")): Promise<void> {
  clearGeneration += 1;
  goLive(undefined);
  await rm(join(userData, DIRECTORY), { recursive: true, force: true, maxRetries: 5 });
}

export class ElectronAiProviderStore {
  readonly #path: string;

  public constructor(userData = app.getPath("userData")) {
    this.#path = join(userData, DIRECTORY, "config.coolto");
  }

  /**
   * A read that fails (Keychain access denied, a DPAPI hiccup, a file briefly locked) keeps
   * the config in use: the defaults would point AI calls, and the address Settings shows
   * for a key-less save, at a host the stored key was never entered for. With nothing
   * loaded yet the failure is reported, as a key-less save over an unreadable key is.
   */
  public async load(): Promise<AiProviderConfig> {
    const generation = clearGeneration;
    const stored = await this.#read();
    // A clear ran meanwhile: what was read is gone, and is not reinstalled.
    if (generation !== clearGeneration) return this.#merge(undefined);
    if (stored === UNREADABLE) {
      if (live) return live;
      throw new Error(UNREADABLE_KEY_MESSAGE);
    }
    const config = this.#merge(stored);
    goLive(config);
    return config;
  }

  public async save(input: Partial<AiProviderConfig>): Promise<AiProviderPublicView> {
    if (input.baseUrl !== undefined) assertAiProviderBaseUrl(input.baseUrl);
    // Read once: a key that cannot be decrypted now (Keychain access denied, a DPAPI key
    // change, a file briefly locked) must not be overwritten by the empty default.
    const keyEntered = Boolean(input.apiKey?.trim());
    const stored = await this.#read();
    if (!keyEntered && stored === UNREADABLE) {
      throw new Error(UNREADABLE_KEY_MESSAGE);
    }
    const current = this.#merge(stored);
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
    goLive(next);
    return toAiProviderPublicView(next);
  }

  public async publicView(): Promise<AiProviderPublicView> {
    return toAiProviderPublicView(await this.load());
  }

  #merge(stored: Partial<AiProviderConfig> | undefined | typeof UNREADABLE): AiProviderConfig {
    return mergeAiProviderWithEnv(stored === UNREADABLE ? {} : stored ?? {}, readAiProviderFromEnv());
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
