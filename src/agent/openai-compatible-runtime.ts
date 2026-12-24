import { createModels, createProvider, type Models, type MutableModels } from "@earendil-works/pi-ai";
import { openAICompletionsApi } from "@earendil-works/pi-ai/api/openai-completions.lazy";

import { DEFAULT_LLM_BASE_URL, DEFAULT_LLM_MODEL_ID } from "../local-desktop.js";
import { AGENT_TEMPERATURE, type AgentDependencies } from "./create-agent.js";
import { reportModelUsage } from "./model-usage.js";
import { isLoopbackAddress, worksWithoutKey } from "./provider-address.js";
import { tidyAnswers } from "./provider-answer-fetch.js";
import { patientFetch } from "./provider-busy-retry.js";
import { LOCAL_FIRST_WORD_MS, localPatience } from "./provider-local-patience.js";
import { providerErrorMessage, PROVIDER_ERRORS, type ProviderRequestOutcome } from
  "./provider-error-message.js";
import { resolveProviderModel } from "./provider-model.js";
import { parameterTolerantFetch } from "./provider-parameter-retry.js";
import { withoutUnopenedReasoning } from "./provider-reasoning-tags.js";
import { assertRoomForReply, observedFetch, withReadableAnswers, WITHOUT_KEY } from "./provider-request.js";
import { fromServer, historyForServer } from "./provider-thinking-replay.js";

export { OPENAI_COMPAT_MAX_TOKENS_CEILING, resolveOpenAiCompatMaxTokens } from "./provider-model.js";

export function createOpenAiCompatibleDependencies(
  modelId = DEFAULT_LLM_MODEL_ID,
  baseUrl = DEFAULT_LLM_BASE_URL,
  getApiKey?: () => string,
  contextWindow?: number,
): AgentDependencies {
  const { model, acceptsTemperature } = resolveProviderModel(
    modelId.trim() || DEFAULT_LLM_MODEL_ID,
    baseUrl.trim().replace(/\/+$/u, "") || DEFAULT_LLM_BASE_URL,
    process.env,
    contextWindow,
  );
  const local = isLoopbackAddress(model.baseUrl);
  const keyless = worksWithoutKey(model.baseUrl);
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
    const provider = `${model.baseUrl}\n${model.id}`;
    const send = local ? localPatience(options?.fetch) : options?.fetch;
    const request = patientFetch(parameterTolerantFetch(send, provider), options?.maxRetries);
    // Always overrides a key the caller passes: that one may belong to another address.
    const history = { ...context, messages: historyForServer(context.messages, modelInput) };
    const stream = registry.streamSimple(modelInput, history, {
      ...options,
      ...(apiKey || !keyless ? { apiKey } : WITHOUT_KEY),
      ...(local ? { timeoutMs: LOCAL_FIRST_WORD_MS } : {}),
      maxRetries: 0,
      fetch: observedFetch(tidyAnswers(request, provider, {
        refused: (refusal) => { outcome.refusal = refusal; },
        wroteCall: () => { outcome.wroteCall = true; },
      }), outcome),
      onPayload: async (payload, payloadModel) => {
        const sent = await options?.onPayload?.(payload, payloadModel) ?? payload;
        assertRoomForReply(sent, options?.maxTokens ?? model.maxTokens);
        return sent;
      },
    });
    const tidy: typeof withoutUnopenedReasoning = (message) => fromServer(withoutUnopenedReasoning(message), model.baseUrl);
    const answer = withReadableAnswers(stream, tidy, (message) => apiKey || keyless
      ? providerErrorMessage(message, outcome, { apiKey, local })
      : PROVIDER_ERRORS.notConfigured);
    reportModelUsage(answer, outcome, model);
    return answer;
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
    handlesThinking: true,
    streamFn: (modelInput, context, options) => streamSimple(modelInput, context, {
      ...options, ...(acceptsTemperature ? { temperature: AGENT_TEMPERATURE } : {}),
    }),
  };
}
