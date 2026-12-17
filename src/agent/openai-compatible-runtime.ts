import {
  createModels,
  type Models,
  type MutableModels,
  type SimpleStreamOptions,
} from "@earendil-works/pi-ai";
import { deepseekProvider } from "@earendil-works/pi-ai/providers/deepseek";

import { DEFAULT_LLM_BASE_URL } from "../local-desktop.js";
import {
  AGENT_TEMPERATURE,
  DEFAULT_MODEL_ID,
  DEFAULT_PROVIDER_ID,
  type AgentDependencies,
} from "./create-agent.js";

/** Many OpenAI-compatible hosts (e.g. Agnes) reject DeepSeek template maxTokens (384k). */
export const OPENAI_COMPAT_MAX_TOKENS_CEILING = 65_536;

export function resolveOpenAiCompatMaxTokens(
  templateMaxTokens: number,
  env: NodeJS.ProcessEnv = process.env,
): number {
  const raw = env.LLM_MAX_TOKENS?.trim();
  if (raw) {
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.floor(parsed);
    }
  }
  return Math.min(templateMaxTokens, OPENAI_COMPAT_MAX_TOKENS_CEILING);
}

export function createOpenAiCompatibleDependencies(
  modelId = DEFAULT_MODEL_ID,
  baseUrl = DEFAULT_LLM_BASE_URL,
  getApiKey?: () => string,
): AgentDependencies {
  // The endpoint is user-configured: its only key is the configured one. No
  // ambient lookup, so a DEEPSEEK_API_KEY in the environment never leaves for
  // a custom base URL.
  const models: MutableModels = createModels({ authContext: NO_AMBIENT_AUTH });
  models.setProvider(deepseekProvider());
  const registered = models.getModel(DEFAULT_PROVIDER_ID, DEFAULT_MODEL_ID);
  if (!registered) {
    throw new Error("OpenAI 兼容运行时缺少默认模型模板");
  }
  const model = {
    ...registered,
    id: modelId.trim() || DEFAULT_MODEL_ID,
    baseUrl: baseUrl.replace(/\/+$/u, "") || DEFAULT_LLM_BASE_URL,
    maxTokens: resolveOpenAiCompatMaxTokens(registered.maxTokens),
  };
  const withAuth = <T extends SimpleStreamOptions | undefined>(options: T) => {
    const apiKey = getApiKey?.().trim();
    return { ...options, ...(apiKey ? { apiKey } : {}) };
  };
  // Compaction calls models.completeSimple directly (pi's generateSummary), so
  // the registry handed out carries the same auth as the agent's streamFn.
  const configuredModels: Models = Object.assign(Object.create(models) as Models, {
    streamSimple: ((modelInput, context, options) =>
      models.streamSimple(modelInput, context, withAuth(options))) satisfies Models["streamSimple"],
    completeSimple: ((modelInput, context, options) =>
      models.completeSimple(modelInput, context, withAuth(options))) satisfies Models["completeSimple"],
  });
  return {
    model,
    models: configuredModels,
    streamFn: (modelInput, context, options) => configuredModels.streamSimple(
      modelInput, context, { ...options, temperature: AGENT_TEMPERATURE },
    ),
  };
}

const NO_AMBIENT_AUTH = {
  env: async () => undefined,
  fileExists: async () => false,
};
