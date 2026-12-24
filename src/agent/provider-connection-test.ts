import type { AssistantMessage, Context } from "@earendil-works/pi-ai";

import type { AiProviderConfig } from "../ai-provider-config.js";
import { isTransientModelError } from "./agent-errors.js";
import { createOpenAiCompatibleDependencies } from "./openai-compatible-runtime.js";
import { isLoopbackAddress } from "./provider-address.js";
import { isProviderError, PROVIDER_ERRORS } from "./provider-error-message.js";

export interface ProviderConnectionResult {
  /** `limited`: the service answers, but the app cannot be sure the model can use its tools. */
  status: "ok" | "limited" | "failed";
  message: string;
  /** The service was reached and it was this model it refused. */
  otherModelMayWork?: true;
}

export const CONNECTION_TEXTS = {
  ok: "连接成功，模型可以使用。",
  noToolCall: "能连接，但模型没有按要求调用工具，导入岗位、生成简历等操作可能无法完成。建议换一个支持工具调用的模型。",
  timeout: "模型服务一直没有回应。本机模型第一次加载较慢，可以稍后再试。",
} as const;

const TIMEOUT_MS = 60_000;
const ABOUT_THE_MODEL = ["modelNotFound", "toolsUnsupported", "badRequest", "forbidden"] as const;
/** Room for a reasoning model to think before it calls the tool. */
const REPLY_TOKENS = 2_048;

/**
 * One small request through the same path as the chat: same address, key, fields and error
 * texts, with one tool to call. What it learns about refused fields serves the chat too.
 */
export async function testProviderConnection(
  config: AiProviderConfig,
  timeoutMs = TIMEOUT_MS,
): Promise<ProviderConnectionResult> {
  const { model, streamFn } = createOpenAiCompatibleDependencies(
    config.modelId, config.baseUrl, () => config.apiKey, config.contextWindow,
  );
  const context: Context = {
    systemPrompt: "This is a connection check. Call the tool confirm_connection once. Do not write anything else.",
    messages: [{ role: "user", content: "Call confirm_connection with ready set to true.", timestamp: Date.now() }],
    tools: [{
      name: "confirm_connection",
      description: "Confirms that tool calls work.",
      parameters: { type: "object", properties: { ready: { type: "boolean" } }, required: ["ready"] } as never,
    }],
  };
  const stream = await streamFn(model, context, {
    maxTokens: Math.min(REPLY_TOKENS, model.maxTokens), signal: AbortSignal.timeout(timeoutMs), maxRetries: 0,
  });
  return describe(await stream.result(), isLoopbackAddress(config.baseUrl));
}

function describe(message: AssistantMessage, local: boolean): ProviderConnectionResult {
  if (message.stopReason === "aborted") return { status: "failed", message: CONNECTION_TEXTS.timeout };
  if (message.stopReason === "error") {
    const text = message.errorMessage ?? "";
    if (isProviderError(text, "toolCallAsText")) return { status: "limited", message: CONNECTION_TEXTS.noToolCall };
    // The chat retries a dropped connection by itself; here it is the answer.
    const dropped = !text || isTransientModelError(text);
    return { status: "failed", message: !dropped ? text
      : local ? PROVIDER_ERRORS.localUnreachable : PROVIDER_ERRORS.unreachable,
      ...(ABOUT_THE_MODEL.some((reason) => isProviderError(text, reason)) ? { otherModelMayWork: true } : {}) };
  }
  return message.content.some((part) => part.type === "toolCall")
    ? { status: "ok", message: CONNECTION_TEXTS.ok }
    : { status: "limited", message: CONNECTION_TEXTS.noToolCall };
}
