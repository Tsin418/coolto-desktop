import type { Api, Model, OpenAICompletionsCompat } from "@earendil-works/pi-ai";

import { isAliyunAddress, isAnthropicAddress, isDeepSeekAddress, isMiniMaxAddress, isOpenAiAddress } from "./provider-address.js";
import { catalogueModelsAt, DEEPSEEK_TEMPLATE, findModel, findOpenAiModel } from "./provider-catalogue.js";

type ChatModel = Model<"openai-completions">;

/** Largest reply this app asks for. Many hosts reject the 384k DeepSeek's entry allows. */
export const OPENAI_COMPAT_MAX_TOKENS_CEILING = 65_536;

/**
 * Limits for a model pi-ai's catalogue does not list. 95% of its 644 Chat Completions
 * models have a window of at least 128,000 and 89% accept a 16,384-token reply. The window
 * cannot be much smaller: instructions and tools alone take up to about 17,000 tokens when a resume is written,
 * and pi-ai asks for a one-token reply once it believes the window is full.
 */
export const UNLISTED_CONTEXT_WINDOW = 128_000;
export const UNLISTED_MAX_TOKENS = 16_384;

/**
 * The fields every Chat Completions server knows. pi-ai's URL detection takes an unknown
 * host for OpenAI and would add `store`, `strict`, `developer`, `reasoning_effort` and
 * `max_completion_tokens`, which are OpenAI's own. Everything else stays detected.
 */
const PORTABLE_COMPAT: OpenAICompletionsCompat = {
  supportsStore: false,
  supportsDeveloperRole: false,
  supportsReasoningEffort: false,
  supportsStrictMode: false,
  maxTokensField: "max_tokens",
};

/**
 * OpenAI's model pages: these take tools through Chat Completions only with reasoning off
 * (developers.openai.com/api/docs/models/gpt-6-luna and gpt-6-sol, 2026-12-25). pi-ai does not
 * list them yet, so without this the field is left out and every tool request is refused.
 */
const TOOLS_WITH_REASONING_OFF = /^gpt-6-(?:luna|sol)(?:-\d{4}-\d{2}-\d{2})?$/iu;
const ALWAYS_OFF = { off: "none", minimal: "none", low: "none", medium: "none", high: "none", xhigh: "none" };

export interface ProviderModel {
  model: ChatModel;
  /** Whether a temperature may be sent; some models accept only their default. */
  acceptsTemperature: boolean;
}

/**
 * What pi-ai knows about this model at this address, or cautious values when it knows nothing.
 * A window the user entered wins: only they know how a local server was started.
 */
export function resolveProviderModel(
  id: string,
  baseUrl: string,
  env: NodeJS.ProcessEnv = process.env,
  contextWindow?: number,
): ProviderModel {
  const withLimits = (model: ChatModel): ChatModel => {
    const window = contextWindow ?? model.contextWindow;
    return { ...model, contextWindow: window,
      maxTokens: resolveOpenAiCompatMaxTokens(model.maxTokens, env, window) };
  };
  if (isDeepSeekAddress(baseUrl)) {
    return { model: withLimits({ ...DEEPSEEK_TEMPLATE, id, baseUrl }), acceptsTemperature: true };
  }
  const listed = catalogueModelsAt(baseUrl);
  const entry = findModel(listed, id);
  const relayed = listed.length === 0 ? findOpenAiModel(id) : undefined;
  const { compat: _compat, ...known } = entry ?? unlistedModel(id);
  const listedCompat = entry && isChatModel(entry) ? entry.compat : hostCompat(baseUrl, listed, relayed);
  // Aliyun streams no tool call of a GLM model unless it is asked to.
  const compat = isAliyunAddress(baseUrl) && /glm/iu.test(id) ? { ...listedCompat, zaiToolStream: true } : listedCompat;
  // A relay with exactly this name passes it to OpenAI. One that refuses the field names it, and it is left out.
  const relayedOff = !entry && listed.length === 0 && !isOpenAiAddress(baseUrl) && TOOLS_WITH_REASONING_OFF.test(id);
  const reasoningOff = relayedOff || (!entry && isOpenAiAddress(baseUrl) && TOOLS_WITH_REASONING_OFF.test(id));
  return {
    model: withLimits({
      ...known, id, baseUrl, api: "openai-completions", ...(compat ? { compat } : {}),
      ...(relayedOff ? { compat: { ...PORTABLE_COMPAT, supportsReasoningEffort: true,
        maxTokensField: "max_completion_tokens" as const } } : {}),
      ...(reasoningOff ? { reasoning: true, thinkingLevelMap: ALWAYS_OFF } : {}),
    }),
    // MiniMax's docs: its models keep temperature at 1, and it refuses inside a 200 answer.
    acceptsTemperature: isMiniMaxAddress(baseUrl) || relayedOff ? false : entry || relayed
      ? !isReasoningModel((entry ?? relayed)!)
      // An id missing from OpenAI's or Anthropic's own list is most likely newer, and those refuse one.
      : !isOpenAiAddress(baseUrl) && !isAnthropicAddress(baseUrl),
  };
}

/** `LLM_MAX_TOKENS` wins; otherwise the model's own limit up to the app's ceiling. */
export function resolveOpenAiCompatMaxTokens(
  modelMaxTokens: number,
  env: NodeJS.ProcessEnv = process.env,
  contextWindow = Number.POSITIVE_INFINITY,
): number {
  const configured = Number(env.LLM_MAX_TOKENS?.trim() || Number.NaN);
  // Compaction reserves the reply inside the window, so a reply limit near the window (102
  // catalogue entries list the same number for both) would leave no room for the conversation.
  if (Number.isFinite(configured) && configured >= 1) {
    return Math.min(Math.floor(configured), Math.floor(contextWindow / 2));
  }
  return Math.min(modelMaxTokens, OPENAI_COMPAT_MAX_TOKENS_CEILING, Math.floor(contextWindow / 4));
}

function unlistedModel(id: string): ChatModel {
  return {
    id, name: id, api: "openai-completions", provider: "openai-compatible", baseUrl: "",
    reasoning: false, input: ["text"],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: UNLISTED_CONTEXT_WINDOW, maxTokens: UNLISTED_MAX_TOKENS,
  };
}

/**
 * How to talk to a host about a model that has no Chat Completions entry of its own: as its
 * listed models are talked to. OpenAI's rules are what URL detection falls back to, and they
 * also hold for one of OpenAI's reasoning models behind a relay.
 */
function hostCompat(
  baseUrl: string,
  listed: readonly Model<Api>[],
  relayed: Model<Api> | undefined,
): OpenAICompletionsCompat | undefined {
  if (isOpenAiAddress(baseUrl)) return undefined;
  const sibling = listed.find(isChatModel);
  if (sibling) return sibling.compat && pickHostFields(sibling.compat);
  return relayed && isReasoningModel(relayed)
    ? { ...PORTABLE_COMPAT, maxTokensField: "max_completion_tokens" }
    : PORTABLE_COMPAT;
}

function pickHostFields(compat: OpenAICompletionsCompat): OpenAICompletionsCompat {
  return Object.fromEntries(Object.keys(PORTABLE_COMPAT)
    .map((key) => [key, compat[key as keyof OpenAICompletionsCompat]])
    .filter(([, value]) => value !== undefined));
}

function isChatModel(model: Model<Api>): model is ChatModel {
  return model.api === "openai-completions";
}

/** The catalogue has no temperature flag; reasoning models are the ones that fix it. */
function isReasoningModel(model: Model<Api>): boolean {
  return model.reasoning || model.thinkingLevelMap?.off === null;
}
