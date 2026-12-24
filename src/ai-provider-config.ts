import { isDeepSeekAddress, isOpenAiAddress, isSameServer } from "./agent/provider-address.js";
import {
  DEFAULT_LLM_BASE_URL,
  DEFAULT_LLM_MODEL_ID,
  OPENAI_LLM_BASE_URL,
} from "./local-desktop.js";

export { DEFAULT_LLM_BASE_URL } from "./local-desktop.js";

/**
 * Used when the environment points at OpenAI and names no model. It takes tools over Chat
 * Completions and is in pi-ai's catalogue; gpt-4.1-mini is switched off on 2027-01-14.
 */
export const DEFAULT_OPENAI_MODEL_ID = "gpt-5.6-luna";

/** Names DeepSeek switched off on 2026-07-24. The app used to fill in the first one itself. */
const RETIRED_DEEPSEEK_MODELS = new Set(["deepseek-chat", "deepseek-reasoner"]);

export interface AiProviderConfig {
  baseUrl: string;
  apiKey: string;
  modelId: string;
  /** Tokens the model can handle at once, when the user knows better than the catalogue. */
  contextWindow?: number;
}

export interface AiProviderPublicView {
  baseUrl: string;
  modelId: string;
  hasApiKey: boolean;
  contextWindow?: number;
  /** Services the user connected before and can switch to. */
  others?: AiProviderPublicView[];
}

/** Below this a number was most likely meant in thousands ("128"). */
export const MIN_CONTEXT_WINDOW = 1_024;
export const MAX_CONTEXT_WINDOW = 10_000_000;

export function isContextWindow(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value)
    && value >= MIN_CONTEXT_WINDOW && value <= MAX_CONTEXT_WINDOW;
}

export function normalizeAiProviderConfig(
  input: Partial<AiProviderConfig>,
  fallback: Partial<AiProviderConfig> = {},
): AiProviderConfig {
  const baseUrl = trimOrDefault(input.baseUrl, fallback.baseUrl, DEFAULT_LLM_BASE_URL);
  const modelId = trimOrDefault(input.modelId, fallback.modelId, DEFAULT_LLM_MODEL_ID);
  const contextWindow = [input.contextWindow, fallback.contextWindow].find(isContextWindow);
  return {
    baseUrl,
    apiKey: trimOrDefault(input.apiKey, fallback.apiKey, ""),
    modelId: isDeepSeekAddress(baseUrl) && RETIRED_DEEPSEEK_MODELS.has(modelId)
      ? DEFAULT_LLM_MODEL_ID : modelId,
    ...(contextWindow ? { contextWindow } : {}),
  };
}

/**
 * Fills unset fields from the environment, but an environment key only goes to
 * the address the environment itself names (or the default one): a saved custom
 * Base URL without its own key must never receive a DEEPSEEK/OPENAI/LLM key.
 */
export function mergeAiProviderWithEnv(
  input: Partial<AiProviderConfig>,
  env: Partial<AiProviderConfig>,
): AiProviderConfig {
  const config = normalizeAiProviderConfig(input, env);
  if (input.apiKey?.trim()) return config;
  const envBaseUrl = env.baseUrl?.trim() || DEFAULT_LLM_BASE_URL;
  return sameBaseUrl(config.baseUrl, envBaseUrl) ? config : { ...config, apiKey: "" };
}

function sameBaseUrl(left: string, right: string): boolean {
  return left.trim().replace(/\/+$/u, "") === right.trim().replace(/\/+$/u, "");
}

/**
 * `LLM_*` is the app's own configuration: its key goes to the address it names, or the
 * default one. A vendor's variable is often set system-wide for other tools, so its key
 * only goes to that vendor: OPENAI_API_KEY to OPENAI_BASE_URL (OpenAI when unset),
 * DEEPSEEK_API_KEY to DeepSeek. An address without its own key stays without one.
 */
export function readAiProviderFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): Partial<AiProviderConfig> {
  const read = (name: string) => env[name]?.trim() || "";
  const openAiKey = read("OPENAI_API_KEY");
  const deepSeekKey = read("DEEPSEEK_API_KEY");
  const onlyOpenAiKey = openAiKey && !deepSeekKey && !read("LLM_API_KEY");
  const baseUrl = read("LLM_BASE_URL") || read("OPENAI_BASE_URL")
    || (onlyOpenAiKey ? OPENAI_LLM_BASE_URL : "");
  const address = baseUrl || DEFAULT_LLM_BASE_URL;
  const vendorKey = isSameServer(address, read("OPENAI_BASE_URL") || OPENAI_LLM_BASE_URL) && openAiKey
    || isSameServer(address, DEFAULT_LLM_BASE_URL) && deepSeekKey
    || "";
  const contextWindow = Number(read("LLM_CONTEXT_WINDOW"));
  return {
    baseUrl,
    apiKey: read("LLM_API_KEY") || vendorKey,
    modelId: read("LLM_MODEL") || read("COOLTO_MODEL")
      || (isOpenAiAddress(address) ? DEFAULT_OPENAI_MODEL_ID : ""),
    ...(isContextWindow(contextWindow) ? { contextWindow } : {}),
  };
}

export function toAiProviderPublicView(
  config: AiProviderConfig,
): AiProviderPublicView {
  return {
    baseUrl: config.baseUrl,
    modelId: config.modelId,
    hasApiKey: config.apiKey.length > 0,
    ...(config.contextWindow ? { contextWindow: config.contextWindow } : {}),
  };
}

function trimOrDefault(
  value: string | undefined,
  fallback: string | undefined,
  defaultValue: string,
): string {
  const next = value?.trim() || fallback?.trim() || "";
  return next || defaultValue;
}
