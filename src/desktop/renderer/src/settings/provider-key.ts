/**
 * Which service a pasted key is from, read from its shape on this computer. The key itself is
 * never sent anywhere to find out. Sources, checked 2026-12-24:
 *   OpenRouter, OpenAI, Claude, Gemini `AIza`: openrouter.ai/docs/guides/features/guardrails/secret-formats
 *   Gemini `AQ.`, DeepSeek, Kimi, MiniMax `sk-api-`, Zhipu: the detectors of github.com/betterleaks/betterleaks
 *   MiniMax `sk-cp-`: platform.minimax.io/docs/token-plan/minimax-cli
 *   Qianfan: docs.openclaw.ai/zh-CN/providers/qianfan
 *   Aliyun `sk-ws`: help.aliyun.com/zh/model-studio/apikey
 *   Volcengine: its server answers "format is incorrect" to every other shape
 */
const SHAPES: ReadonlyArray<readonly [shape: RegExp, services: readonly string[]]> = [
  [/^sk-or-/u, ["openrouter"]],
  [/^sk-ant-/u, ["anthropic"]],
  [/^sk-(?:proj|svcacct|admin)-|^sk-.*T3BlbkFJ/u, ["openai"]],
  [/^AIza[\w-]{30,}$|^AQ\.[\w-]{20,}$/u, ["gemini"]],
  [/^bce-v3\//u, ["qianfan"]],
  [/^[0-9a-f]{32}\.[A-Za-z0-9]{16,17}$/iu, ["zhipu"]],
  [/^(?:ark-)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:-[0-9a-z]+)?$/iu, ["volcengine"]],
  [/^sk-ws/u, ["dashscope", "dashscope-intl"]],
  [/^sk-(?:api|cp)-/u, ["minimax", "minimax-intl"]],
  [/^sk-[0-9a-f]{32}$/iu, ["deepseek", "dashscope", "dashscope-intl"]],
  [/^sk-[a-z]{48}$/u, ["siliconflow", "moonshot", "moonshot-intl", "tokenhub"]],
  [/^sk-[\w-]{48}$/u, ["moonshot", "moonshot-intl", "siliconflow", "tokenhub"]],
  [/^sk-/u, ["deepseek", "dashscope", "moonshot", "siliconflow", "tokenhub", "openai"]],
];

/** The name of a key in front of it, as chats and config files write it: `API Key：`, `"apiKey": `, `密钥:`. */
const KEY_NAME = /^["'{\s]*(?:api[\s_-]*)?(?:key|token|密钥|秘钥)["']?\s*[=:：]\s*/iu;

/** Drops what comes along when a key is copied out of a page, a chat or a config file. */
export function tidyKey(text: string): string {
  const line = text.trim().replace(/^(?:export\s+)?[A-Z][A-Z0-9_]*\s*[=:]\s*/u, "").replace(KEY_NAME, "")
    .replace(/^(?:authorization:\s*)?bearer\s+/iu, "");
  return line.replace(/^["'“”‘’`]+|["'“”‘’`,;]+$/gu, "").replace(/[\s\u200b-\u200d\ufeff]/gu, "");
}

/** The services this key can be from; one when its shape is theirs alone, none when it says nothing. */
export function guessProviders(key: string): readonly string[] {
  const tidy = tidyKey(key);
  return SHAPES.find(([shape]) => shape.test(tidy))?.[1] ?? [];
}
