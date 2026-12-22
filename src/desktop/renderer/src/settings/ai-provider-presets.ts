import { addressHost, isLoopbackAddress } from "../../../../agent/provider-address.js";

export interface AiProviderPreset {
  id: string;
  /** Product names; the same in every language. */
  label: string;
  baseUrl: string;
  /** The page of the provider where the user makes a key. */
  keyPage?: string;
}

/**
 * Chat Completions addresses, each taken from the provider's own documentation in December
 * 2026. Model names change too often to list: the user copies one from the provider.
 */
export const AI_PROVIDER_PRESETS: readonly AiProviderPreset[] = [
  { id: "deepseek", label: "DeepSeek", baseUrl: "https://api.deepseek.com", keyPage: "https://platform.deepseek.com/api_keys" },
  { id: "openai", label: "OpenAI", baseUrl: "https://api.openai.com/v1", keyPage: "https://platform.openai.com/api-keys" },
  { id: "dashscope", label: "Qwen (DashScope)", baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    keyPage: "https://bailian.console.aliyun.com/" },
  { id: "moonshot", label: "Kimi (Moonshot)", baseUrl: "https://api.moonshot.cn/v1",
    keyPage: "https://platform.moonshot.cn/console/api-keys" },
  { id: "zhipu", label: "GLM (Zhipu)", baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    keyPage: "https://open.bigmodel.cn/usercenter/apikeys" },
  { id: "siliconflow", label: "SiliconFlow", baseUrl: "https://api.siliconflow.cn/v1",
    keyPage: "https://cloud.siliconflow.cn/account/ak" },
  { id: "openrouter", label: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", keyPage: "https://openrouter.ai/keys" },
  { id: "ollama", label: "Ollama", baseUrl: "http://localhost:11434/v1" },
  { id: "lmstudio", label: "LM Studio", baseUrl: "http://localhost:1234/v1" },
];

export const CUSTOM_PROVIDER = "custom";

/** The choice an address belongs to; any address of the user's own is "custom". */
export function presetFor(baseUrl: string): string {
  const address = trimmed(baseUrl);
  return AI_PROVIDER_PRESETS.find((preset) => preset.baseUrl === address)?.id ?? CUSTOM_PROVIDER;
}

/** Whether a key would cross the internet unencrypted: plain http to anything but this computer or the local network. */
export function sendsKeyInTheOpen(baseUrl: string): boolean {
  if (!/^\s*http:\/\//iu.test(baseUrl)) return false;
  const host = addressHost(baseUrl).replace(/^\[|\]$/gu, "");
  if (!host || isLoopbackAddress(baseUrl)) return false;
  // A name without a dot, and these endings, only exist inside a local network.
  if (!/[.:]/u.test(host) || /\.(?:local|lan|home|internal|home\.arpa)$/u.test(host)) return false;
  return !/^(?:10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|f[cd][0-9a-f]{2}:|fe80:)/u
    .test(host);
}

/** "128000", "128k" or "1M". Undefined when empty, NaN when it is not a number of tokens. */
export function parseContextWindow(text: string): number | undefined {
  const value = text.trim().replace(/[,\s_]/gu, "");
  if (!value) return undefined;
  const match = /^(\d+(?:\.\d+)?)([km]?)$/iu.exec(value);
  if (!match) return Number.NaN;
  const unit = { "": 1, k: 1_000, m: 1_000_000 }[match[2]!.toLowerCase()]!;
  return Math.round(Number(match[1]) * unit);
}

/** Instructions and tools take about 30,000 tokens before the first word of the chat. */
export const COMFORTABLE_CONTEXT_WINDOW = 64_000;

function trimmed(address: string): string {
  return address.trim().replace(/\/+$/u, "");
}
