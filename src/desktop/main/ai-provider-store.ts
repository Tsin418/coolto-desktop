import { readFile, rm } from "node:fs/promises";
import { dirname, join } from "node:path";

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
import { tidyAddress, worksWithoutKey } from "../../agent/provider-address.js";
import { DEFAULT_LLM_BASE_URL } from "../../local-desktop.js";
import { assertAiProviderBaseUrl, isSameAiProviderServer } from "./ai-provider-base-url.js";
import { inUse, parseSavedProviders, savedFor, withInUse, without, type SavedAiProviders } from "./ai-provider-saved.js";
import { setAiProviderOverride } from "../../ai-provider-runtime.js";
import { writeFileDurably } from "./sync/durable-file-write.js";

const UNREADABLE = Symbol("unreadable");
const DIRECTORY = "ai-provider";
const UNREADABLE_KEY_MESSAGE = "无法读取已保存的 AI 接口设置，请重新填写接口地址、模型名和 API Key 后保存";
const KEY_FOR_OTHER_SERVER =
  "接口地址换成了另一台服务器，已保存的 API Key 只用于原地址。请重新输入新地址的 API Key。";

const NOT_SAVED = "没有找到这个已保存的服务，请重新连接";
const MODEL_REQUIRED = "请填写模型名，它写在模型服务商的文档里";
const INVALID_CONTEXT_WINDOW = "上下文长度无效，请填写 token 数，例如 128000";

/** The config AI calls use now: the last one read or saved successfully. */
let live: AiProviderConfig | undefined;
/** The file as last read or written: a save while it cannot be read must not drop the other services. */
let liveSaved: SavedAiProviders | undefined;
/** Bumped by a local clear, so a read that started before it cannot bring the key back. */
let clearGeneration = 0;

function goLive(config: AiProviderConfig | undefined, saved?: SavedAiProviders): void {
  live = config;
  liveSaved = saved;
  setAiProviderOverride(config);
}

/**
 * "Clear local data": forgets the provider config (API key included) in memory, then
 * removes the stored file and any temporary file an interrupted save left next to it.
 */
export async function clearStoredAiProvider(userData = app.getPath("userData")): Promise<void> {
  clearGeneration += 1;
  goLive(undefined);
  await removeStored(join(userData, DIRECTORY));
}

const removeStored = (directory: string): Promise<void> => rm(directory, { recursive: true, force: true, maxRetries: 5 });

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
  public load(): Promise<AiProviderConfig> {
    return this.#inTurn(() => this.#load());
  }

  async #load(): Promise<AiProviderConfig> {
    const generation = clearGeneration;
    const stored = await this.#read();
    // A clear ran meanwhile: what was read is gone, and is not reinstalled.
    if (generation !== clearGeneration) return this.#merge(undefined);
    if (stored === UNREADABLE) {
      if (live) return live;
      throw new Error(UNREADABLE_KEY_MESSAGE);
    }
    const config = this.#merge(stored);
    goLive(config, stored);
    return config;
  }

  /** What was read or written last is what the chat uses, so they take turns. `asked`: before or after a clear. */
  #last: Promise<unknown> = Promise.resolve();
  #inTurn<T>(change: (asked: number) => Promise<T>): Promise<T> {
    const asked = clearGeneration;
    const done = this.#last.then(() => change(asked));
    this.#last = done.catch(() => undefined);
    return done;
  }

  public save(input: Partial<AiProviderConfig>): Promise<AiProviderPublicView> {
    return this.#inTurn(async (asked) => {
      const { next, stored } = await this.#enter(input, true);
      // A key that cannot be read any more is replaced by the one just entered.
      return this.#write(withInUse((stored === UNREADABLE ? liveSaved : stored) ?? {}, next), asked);
    });
  }

  /** Switches to a service the user connected before, with its own key and model. */
  public use(baseUrl: string): Promise<AiProviderPublicView> {
    return this.#inTurn(async (asked) => {
      const saved = await this.#readable();
      const next = savedFor({ others: saved.others ?? [] }, baseUrl);
      if (!next) throw new Error(NOT_SAVED);
      return this.#write(withInUse(saved, normalizeAiProviderConfig(next)), asked);
    });
  }

  /** Forgets one service with its key. */
  public forget(baseUrl: string): Promise<AiProviderPublicView> {
    return this.#inTurn(async (asked) => this.#write(without(await this.#readable(), baseUrl), asked));
  }

  async #write(saved: SavedAiProviders, asked: number): Promise<AiProviderPublicView> {
    if (!safeStorage.isEncryptionAvailable()) {
      throw new Error("系统安全存储不可用，拒绝保存 API Key");
    }
    await writeFileDurably(this.#path, safeStorage.encryptString(JSON.stringify(saved))).catch((error: unknown) => {
      // A clear that removed the folder under this write is not a failed save.
      if (asked === clearGeneration) throw error;
    });
    // The data on this computer was cleared meanwhile: the keys must not outlive that.
    if (asked !== clearGeneration) {
      await removeStored(dirname(this.#path));
      return viewOf(this.#merge(undefined), undefined);
    }
    const config = this.#merge(saved);
    goLive(config, saved);
    return viewOf(config, saved);
  }

  /**
   * The config the values in the form stand for: an empty key field means the saved key.
   * `naming` is off for asking which models there are.
   */
  public async entered(input: Partial<AiProviderConfig>, naming = true): Promise<AiProviderConfig> {
    return (await this.#enter(input, naming)).next;
  }

  async #enter(
    entered: Partial<AiProviderConfig>,
    naming: boolean,
  ): Promise<{ next: AiProviderConfig; stored: SavedAiProviders | undefined | typeof UNREADABLE }> {
    const input = entered.baseUrl === undefined ? entered : { ...entered, baseUrl: tidyAddress(entered.baseUrl) };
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
    const inUseNow = this.#merge(stored);
    const inUseAnswers = !input.baseUrl || (inUseNow.apiKey && isSameAiProviderServer(input.baseUrl, inUseNow.baseUrl));
    const other = stored === UNREADABLE || !stored || inUseAnswers ? undefined : savedFor(stored, input.baseUrl!);
    const current = other ? normalizeAiProviderConfig(other) : inUseNow;
    const next = normalizeAiProviderConfig({
      baseUrl: input.baseUrl ?? current.baseUrl,
      modelId: input.modelId ?? current.modelId,
      apiKey: keyEntered && input.apiKey ? input.apiKey : current.apiKey,
      ...(input.contextWindow ? { contextWindow: input.contextWindow } : {}),
    });
    // Only the default address has a default model.
    if (naming && input.modelId?.trim() === "" && !isSameAiProviderServer(next.baseUrl, DEFAULT_LLM_BASE_URL)) {
      throw new Error(MODEL_REQUIRED);
    }
    if (!keyEntered && current.apiKey && !isSameAiProviderServer(next.baseUrl, current.baseUrl)) {
      // A model server of the user's own usually has no key at all.
      if (worksWithoutKey(next.baseUrl)) return { next: { ...next, apiKey: "" }, stored };
      throw new Error(KEY_FOR_OTHER_SERVER);
    }
    return { next, stored };
  }

  public async publicView(): Promise<AiProviderPublicView> {
    const config = await this.load();
    const stored = await this.#read();
    return viewOf(config, stored === UNREADABLE ? undefined : stored);
  }

  #merge(stored: SavedAiProviders | undefined | typeof UNREADABLE): AiProviderConfig {
    return mergeAiProviderWithEnv(stored === UNREADABLE ? {} : inUse(stored ?? {}), readAiProviderFromEnv());
  }

  async #readable(): Promise<SavedAiProviders> {
    const stored = await this.#read();
    if (stored === UNREADABLE) throw new Error(UNREADABLE_KEY_MESSAGE);
    return stored ?? {};
  }

  async #read(): Promise<SavedAiProviders | undefined | typeof UNREADABLE> {
    try {
      return parseSavedProviders(safeStorage.decryptString(await readFile(this.#path)));
    } catch (error: unknown) {
      if (error instanceof Error && "code" in error
        && (error as NodeJS.ErrnoException).code === "ENOENT") {
        return undefined;
      }
      return UNREADABLE;
    }
  }
}

/** What the window may know: never a key. */
function viewOf(config: AiProviderConfig, saved: SavedAiProviders | undefined): AiProviderPublicView {
  // Without a key the config is only the default, and a saved service at that address is still one to switch to.
  const others = (saved?.others ?? []).filter((item) => !config.apiKey || !isSameAiProviderServer(item.baseUrl, config.baseUrl));
  return { ...toAiProviderPublicView(config), ...(others.length ? { others: others.map(toAiProviderPublicView) } : {}) };
}
