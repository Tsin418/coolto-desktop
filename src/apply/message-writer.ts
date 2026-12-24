/** One question to the configured model, with one tool to answer with. Not a loop: it reads and writes nothing else. */
import type { Context } from "@earendil-works/pi-ai";

import { isTransientModelError, MODEL_TRANSIENT_ERROR } from "../agent/agent-errors.js";
import type { AgentDependencies } from "../agent/create-agent.js";
import type { ApplyFacts } from "./apply-facts.js";
import type { ApplySource, ApplyWay } from "./apply-types.js";
import { unsupportedClaims, usedSources } from "./message-check.js";
import { APPLY_WRITER_PROMPT, applyQuestion, correction, WAY_LIMITS } from "./message-prompt.js";

export interface WrittenApplyText {
  body: string;
  sources: ApplySource[];
  doubts: string[];
}

export interface ApplyWriteRequest {
  facts: ApplyFacts;
  way: ApplyWay;
  /** What the user wants to be different, and the text it is about. */
  wish?: string | undefined;
  current?: string | undefined;
}

const TOOL = "write_apply_text";
/** Room for a model that thinks before it writes. */
const REPLY_TOKENS = 8_000;

export async function writeApplyText(
  { model, streamFn }: Pick<AgentDependencies, "model" | "streamFn">,
  request: ApplyWriteRequest,
  signal?: AbortSignal,
): Promise<WrittenApplyText> {
  const { facts, way } = request;
  const ask = async (question: string): Promise<WrittenApplyText> => {
    const stream = await streamFn(model, context(question), {
      maxTokens: Math.min(REPLY_TOKENS, model.maxTokens), ...(signal ? { signal } : {}),
    });
    const message = await stream.result();
    signal?.throwIfAborted();
    if (message.stopReason === "error" || message.stopReason === "aborted") {
      const reason = message.errorMessage ?? "";
      throw new Error(!reason || isTransientModelError(reason) ? MODEL_TRANSIENT_ERROR : reason);
    }
    // Half a text reads like a finished one, and the user would send it.
    if (message.stopReason === "length") throw new Error("模型没有写完就停了，请重试，或在「设置」里换一个模型");
    const call = message.content.find((part) => part.type === "toolCall");
    const input = call?.type === "toolCall" ? call.arguments as { text?: unknown; source_ids?: unknown } : {};
    // A model without tools answers in words; those are the text.
    const plain = message.content.flatMap((part) => part.type === "text" ? [part.text] : []).join("").trim();
    const body = (typeof input.text === "string" ? input.text : plain).replace(/\r\n?/gu, "\n").trim();
    if (!body) throw new Error("模型没有写出内容，请重试，或直接修改现有的文字");
    const named = Array.isArray(input.source_ids) ? input.source_ids.filter((id) => typeof id === "string") : [];
    return { body, sources: usedSources(body, facts, named), doubts: unsupportedClaims(body, facts) };
  };
  const question = applyQuestion(request);
  const first = await ask(question);
  const tooLong = first.body.length > WAY_LIMITS[way].hard;
  if (!first.doubts.length && !tooLong) return first;
  // One correction; what is still unproven is shown to the user, who decides.
  const second = await ask(`${question}\n\n${correction(first, tooLong ? way : undefined)}`).catch((error: unknown) => {
    if (signal?.aborted) throw error;
    return first;
  });
  return second.doubts.length <= first.doubts.length ? second : first;
}

function context(question: string): Context {
  return {
    systemPrompt: APPLY_WRITER_PROMPT,
    messages: [{ role: "user", content: question, timestamp: Date.now() }],
    tools: [{
      name: TOOL,
      description: "Hands over the finished text. Call it exactly once.",
      parameters: {
        type: "object", required: ["text", "source_ids"],
        properties: {
          text: { type: "string", description: "The text the user sends, nothing else." },
          source_ids: { type: "array", items: { type: "string" }, description: "The ids of the sources whose facts are in the text." },
        },
      } as never,
    }],
  };
}
