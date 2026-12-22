import { createModels, createProvider, type Models, type MutableModels } from "@earendil-works/pi-ai";
import { openAICompletionsApi } from "@earendil-works/pi-ai/api/openai-completions.lazy";

import { DEFAULT_LLM_BASE_URL } from "../local-desktop.js";
import { AGENT_TEMPERATURE, DEFAULT_MODEL_ID, type AgentDependencies } from "./create-agent.js";
import { isLoopbackAddress } from "./provider-address.js";
import { providerErrorMessage, PROVIDER_ERRORS, type ProviderRequestOutcome } from
  "./provider-error-message.js";
import { resolveProviderModel } from "./provider-model.js";
import { observedFetch, withReadableErrors, WITHOUT_KEY } from "./provider-request.js";

export { OPENAI_COMPAT_MAX_TOKENS_CEILING, resolveOpenAiCompatMaxTokens } from "./provider-model.js";

export function createOpenAiCompatibleDependencies(
  modelId = DEFAULT_MODEL_ID,
  baseUrl = DEFAULT_LLM_BASE_URL,
  getApiKey?: () => string,
): AgentDependencies {
  const { model, acceptsTemperature } = resolveProviderModel(
    modelId.trim() || DEFAULT_MODEL_ID,
    baseUrl.trim().replace(/\/+$/u, "") || DEFAULT_LLM_BASE_URL,
  );
  const local = isLoopbackAddress(model.baseUrl);
  const registry: MutableModels = createModels();
  registry.setProvider(createProvider({
    id: model.provider,
    // The endpoint is user-configured: its only key is the configured one. No ambient
    // lookup, so a key in the environment never leaves for a custom base URL.
    auth: { apiKey: { name: "API Key", resolve: async ({ credential }) =>
      credential?.key ? { auth: { apiKey: credential.key } } : undefined } },
    models: [model],
    api: openAICompletionsApi(),
  }));
  const streamSimple: Models["streamSimple"] = (modelInput, context, options) => {
    const apiKey = getApiKey?.().trim() ?? "";
    const outcome: ProviderRequestOutcome = { sent: false };
    // Always overrides a key the caller passes: that one may belong to another address.
    const stream = registry.streamSimple(modelInput, context, {
      ...options,
      ...(apiKey || !local ? { apiKey } : WITHOUT_KEY),
      fetch: observedFetch(options?.fetch, outcome),
    });
    return withReadableErrors(stream, (message) => apiKey || local
      ? providerErrorMessage(message, outcome, { apiKey, local })
      : PROVIDER_ERRORS.notConfigured);
  };
  // Compaction calls models.completeSimple directly (pi's generateSummary), so
  // the registry handed out carries the same auth as the agent's streamFn.
  const models: Models = Object.assign(Object.create(registry) as Models, {
    streamSimple,
    completeSimple: ((modelInput, context, options) =>
      streamSimple(modelInput, context, options).result()) satisfies Models["completeSimple"],
  });
  return {
    model,
    models,
    streamFn: (modelInput, context, options) => streamSimple(modelInput, context, {
      ...options, ...(acceptsTemperature ? { temperature: AGENT_TEMPERATURE } : {}),
    }),
  };
}
