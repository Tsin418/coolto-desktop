import { addressHost, isLoopbackAddress, isPrivateAddress, isSameServer } from "../../../../agent/provider-address.js";

export type ProviderGroup = "china" | "abroad" | "local";

export interface AiProviderPreset {
  id: string;
  /** Chinese names people know the service by; the catalogue holds the English ones. */
  label: string;
  group: ProviderGroup;
  baseUrl: string;
  /** An address the provider used before and still answers at: a saved one keeps its name. */
  formerUrl?: string;
  /** The page of the provider where the user makes a key. */
  keyPage?: string;
  /** One thing to know before choosing it. */
  note?: string;
}

const ABROAD_NOTE = "需要能访问海外网络。";
const OTHER_SITE_NOTE = "国内站和国际站的 Key 不通用。";

/**
 * Chat Completions addresses. Each one answered a request without a key with "key missing" or
 * "key invalid" on 2026-12-24 (MiniMax China on 2026-12-25), and each key page opened. The services list their models
 * themselves.
 */
export const AI_PROVIDER_PRESETS: readonly AiProviderPreset[] = [
  { id: "deepseek", label: "DeepSeek", group: "china", baseUrl: "https://api.deepseek.com",
    keyPage: "https://platform.deepseek.com/api_keys", note: "推荐：国内可直接注册，按用量付费，价格低，支持 Coolto 需要的工具调用。" },
  { id: "dashscope", label: "通义千问（阿里百炼）", group: "china", baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    keyPage: "https://bailian.console.aliyun.com/cn-beijing/model/settings/api-key", note: OTHER_SITE_NOTE },
  { id: "volcengine", label: "豆包（火山方舟）", group: "china", baseUrl: "https://ark.cn-beijing.volces.com/api/v3",
    keyPage: "https://console.volcengine.com/ark/region:ark+cn-beijing/apiKey", note: "先在火山方舟控制台开通要用的模型，否则会提示找不到模型。" },
  { id: "moonshot", label: "Kimi（月之暗面）", group: "china", baseUrl: "https://api.moonshot.cn/v1",
    keyPage: "https://platform.kimi.com/console/api-keys", note: OTHER_SITE_NOTE },
  { id: "zhipu", label: "智谱 GLM", group: "china", baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    keyPage: "https://bigmodel.cn/usercenter/proj-mgmt/apikeys" },
  { id: "minimax", label: "MiniMax", group: "china", baseUrl: "https://api.minimax.cn/v1",
    formerUrl: "https://api.minimaxi.com/v1", keyPage: "https://platform.minimax.cn/user-center/basic-information/interface-key",
    note: OTHER_SITE_NOTE },
  { id: "siliconflow", label: "硅基流动", group: "china", baseUrl: "https://api.siliconflow.cn/v1",
    keyPage: "https://cloud.siliconflow.cn/account/ak" },
  { id: "qianfan", label: "文心一言（百度千帆）", group: "china", baseUrl: "https://qianfan.baidubce.com/v2",
    keyPage: "https://console.bce.baidu.com/qianfan/ais/console/apiKey" },
  { id: "tokenhub", label: "腾讯混元（TokenHub）", group: "china", baseUrl: "https://tokenhub.tencentmaas.com/v1",
    keyPage: "https://console.cloud.tencent.com/tokenhub/apikey" },
  { id: "openai", label: "OpenAI", group: "abroad", baseUrl: "https://api.openai.com/v1",
    keyPage: "https://platform.openai.com/api-keys", note: ABROAD_NOTE },
  { id: "anthropic", label: "Claude（Anthropic）", group: "abroad", baseUrl: "https://api.anthropic.com/v1",
    keyPage: "https://platform.claude.com/keys/api-keys", note: ABROAD_NOTE },
  { id: "gemini", label: "Gemini（Google）", group: "abroad", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    keyPage: "https://aistudio.google.com/apikey", note: ABROAD_NOTE },
  { id: "openrouter", label: "OpenRouter", group: "abroad", baseUrl: "https://openrouter.ai/api/v1",
    keyPage: "https://openrouter.ai/keys", note: "一个 Key 可以用多家的模型。需要能访问海外网络。" },
  { id: "moonshot-intl", label: "Kimi 国际站", group: "abroad", baseUrl: "https://api.moonshot.ai/v1",
    keyPage: "https://platform.kimi.ai/console/api-keys", note: OTHER_SITE_NOTE },
  { id: "dashscope-intl", label: "通义千问 国际站（新加坡）", group: "abroad", baseUrl: "https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
    keyPage: "https://modelstudio.console.alibabacloud.com/", note: OTHER_SITE_NOTE },
  { id: "minimax-intl", label: "MiniMax 国际站", group: "abroad", baseUrl: "https://api.minimax.io/v1",
    keyPage: "https://platform.minimax.io/user-center/basic-information/interface-key", note: OTHER_SITE_NOTE },
  { id: "ollama", label: "Ollama（本机）", group: "local", baseUrl: "http://localhost:11434/v1" },
  { id: "lmstudio", label: "LM Studio（本机）", group: "local", baseUrl: "http://localhost:1234/v1" },
];

export const CUSTOM_PROVIDER = "custom";
export const RECOMMENDED_PROVIDER = AI_PROVIDER_PRESETS[0]!;

const GROUPS: readonly ProviderGroup[] = ["china", "abroad", "local"];
/** The recommended one, then the ones in China, abroad and on this computer. */
export function serviceOptions(): AiProviderPreset[] {
  return GROUPS.flatMap((group) => AI_PROVIDER_PRESETS.filter((preset) => preset.group === group));
}

export function presetById(id: string): AiProviderPreset | undefined {
  return AI_PROVIDER_PRESETS.find((preset) => preset.id === id);
}

/** The choice an address belongs to; any address of the user's own is "custom". */
export function presetFor(baseUrl: string): string {
  // Both names stand for this computer.
  const address = baseUrl.trim().replace(/\/+$/u, "").replace("//127.0.0.1:", "//localhost:");
  return AI_PROVIDER_PRESETS.find((preset) => preset.baseUrl === address || preset.formerUrl === address)?.id
    ?? CUSTOM_PROVIDER;
}

/** What the user calls this service: its name, or the address they typed. */
export function providerName(baseUrl: string): string {
  const address = baseUrl.replace("//127.0.0.1:", "//localhost:");
  return AI_PROVIDER_PRESETS.find((preset) =>
    isSameServer(preset.baseUrl, address) || isSameServer(preset.formerUrl ?? preset.baseUrl, address))?.label
    ?? (URL.canParse(baseUrl) ? new URL(baseUrl).host : baseUrl);
}

/** Whether a key would cross the internet unencrypted: plain http to anything but this computer or the local network. */
export function sendsKeyInTheOpen(baseUrl: string): boolean {
  if (!/^\s*http:\/\//iu.test(baseUrl) || !addressHost(baseUrl)) return false;
  return !isLoopbackAddress(baseUrl) && !isPrivateAddress(baseUrl);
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
