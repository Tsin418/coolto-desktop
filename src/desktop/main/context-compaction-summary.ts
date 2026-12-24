import {
  convertToLlm, generateSummary, serializeConversation, type AgentMessage,
} from "@earendil-works/pi-agent-core";
import type { Api, Model, Models } from "@earendil-works/pi-ai";

import { stripThinkingParts } from "../../agent/context-policy.js";
import { textTokens } from "./context-compaction-tail.js";

/** pi shrinks the answer to what the window leaves after the input and this margin. */
export const CONTEXT_SAFETY_TOKENS = 4_096;
const SUMMARY_PROMPT_TOKENS = 800;
/** Bounds the wait before a reply after switching a huge conversation to a small model. */
const MAX_PASSES = 6;

/**
 * Summarises a conversation in as many requests as the model's window needs;
 * each one updates the summary of the previous one. Undefined when one fails.
 */
export async function summarizeWithinWindow(
  messages: AgentMessage[],
  models: Models,
  model: Model<Api>,
  summaryTokens: number,
  signal?: AbortSignal,
): Promise<string | undefined> {
  // Reasoning stays out: it may be another service's, and a summary needs what was said and done.
  const { passes, omitted } = summaryPasses(stripThinkingParts(messages), passBudget(model, summaryTokens));
  let summary: string | undefined;
  for (const pass of passes) {
    const next = await generateSummary(pass, models, model, summaryTokens, signal, undefined, summary);
    if (next.ok === false || !next.value || signal?.aborted) return undefined;
    summary = next.value;
  }
  return summary && omitted > 0
    ? `[The ${omitted} oldest messages did not fit and are not part of this summary.]\n\n${summary}`
    : summary;
}

function passBudget(model: Model<Api>, summaryTokens: number): number {
  if (model.contextWindow <= 0) return Number.POSITIVE_INFINITY;
  // The previous summary goes in and the new one comes out.
  const room = model.contextWindow - CONTEXT_SAFETY_TOKENS - 2 * summaryTokens - SUMMARY_PROMPT_TOKENS;
  return Math.max(1_000, Math.floor(room * 0.9));
}

function summaryPasses(messages: AgentMessage[], budget: number) {
  const passes: AgentMessage[][] = [];
  let used = Number.POSITIVE_INFINITY;
  for (const message of messages) {
    const text = serializeConversation(convertToLlm([message]));
    const size = textTokens(text);
    if (used + size > budget) {
      passes.push([]);
      used = 0;
    }
    passes.at(-1)!.push(size > budget ? shortened(message, text, budget) : message);
    used += Math.min(size, budget);
  }
  const kept = passes.slice(-MAX_PASSES);
  return { passes: kept, omitted: passes.slice(0, -MAX_PASSES).flat().length };
}

function shortened(message: AgentMessage, serialized: string, budget: number): AgentMessage {
  let text = serialized;
  for (let size = textTokens(text); size > budget; size = textTokens(text)) {
    text = text.slice(0, Math.floor(text.length * (budget / size) * 0.95));
  }
  // A cut inside an emoji leaves half a character, which some providers reject.
  text = `${text.replace(/[\uD800-\uDBFF]$/u, "")}\n[... truncated]`;
  return message.role === "compactionSummary"
    ? { ...message, summary: text }
    : { ...message, content: [{ type: "text", text }] } as AgentMessage;
}
