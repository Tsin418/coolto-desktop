import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";

import { app, safeStorage } from "electron";

import {
  isContextWindow,
  mergeAiProviderWithEnv,
  normalizeAiProviderConfig,
  readAiProviderFromEnv,
  toAiProviderPublicView,
  type AiProviderConfig,
  type AiProviderPublicView,
} from "../../ai-provider-config.js";
import { isLoopbackAddress } from "../../agent/provider-address.js";
import { DEFAULT_LLM_BASE_URL } from "../../local-desktop.js";
import { assertAiProviderBaseUrl, isSameAiProviderServer } from "./ai-provider-base-url.js";
import { setAiProviderOverride } from "../../ai-provider-runtime.js";
import { writeFileDurably } from "./sync/durable-file-write.js";

const UNREADABLE = Symbol("unreadable");
const DIRECTORY = "ai-provider";
const UNREADABLE_KEY_MESSAGE = "无法读取已保存的 AI 接口设置，请重新填写接口地址、模型名和 API Key 后保存";
const KEY_FOR_OTHER_SERVER =
  "接口地址换成了另一台服务器，已保存的 API Key 只用于原地址。请重新输入新地址的 API Key。";

const MODEL_REQUIRED = "请填写模型名，它写在模型服务商的文档里";
const INVALID_CONTEXT_WINDOW = "上下文长度无效，请填写 token 数，例如 128000";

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
    const next = await this.entered(input);
    if (!safeStorage.isEncryptionAvailable()) {
      throw new Error("系统安全存储不可用，拒绝保存 API Key");
    }
    await writeFileDurably(this.#path, safeStorage.encryptString(JSON.stringify(next)));
    goLive(next);
    return toAiProviderPublicView(next);
  }

  /** The config the values in the form stand for: an empty key field means the saved key. */
  public async entered(input: Partial<AiProviderConfig>): Promise<AiProviderConfig> {
    if (input.baseUrl !== undefined) assertAiProviderBaseUrl(input.baseUrl);
    if (input.contextWindow !== undefined && !isContextWindow(input.contextWindow)) {
      throw new Error(INVALID_CONTEXT_WINDOW);
    }
    // Read once: a key that cannot be decrypted now (Keychain access denied, a DPAPI key
    // change, a file briefly locked) must not be overwritten by the empty default.
    const keyEntered = Boolean(input.apiKey?.trim());
    const stored = await this.#read();
    if (!keyEntered && stored === UNREADABLE) {
      throw new Error(UNREADABLE_KEY_MESSAGE);
    }
    const current = this.#merge(stored);
    const next = normalizeAiProviderConfig({
      baseUrl: input.baseUrl ?? current.baseUrl,
      modelId: input.modelId ?? current.modelId,
      apiKey: keyEntered && input.apiKey ? input.apiKey : current.apiKey,
      ...(input.contextWindow ? { contextWindow: input.contextWindow } : {}),
    });
    // Only the default address has a default model.
    if (input.modelId?.trim() === "" && !isSameAiProviderServer(next.baseUrl, DEFAULT_LLM_BASE_URL)) {
      throw new Error(MODEL_REQUIRED);
    }
    if (!keyEntered && current.apiKey && !isSameAiProviderServer(next.baseUrl, current.baseUrl)) {
      // A model server on this computer usually has no key at all.
      if (isLoopbackAddress(next.baseUrl)) return { ...next, apiKey: "" };
      throw new Error(KEY_FOR_OTHER_SERVER);
    }
    return next;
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
