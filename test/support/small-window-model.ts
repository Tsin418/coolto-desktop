import type { Api, Model } from "@earendil-works/pi-ai";

import { textTokens } from "../../src/desktop/main/context-compaction-tail.js";

const ANSWER_TOKENS = 8_192;

/**
 * The same model with a window that leaves 16,000 tokens for the conversation next to the
 * agent's instructions; the recent tail that a compaction keeps is then 12,000 tokens.
 */
export function smallWindow(model: Model<Api>, agent: { instructionText: string }): Model<Api> {
  const input = Math.ceil((textTokens(agent.instructionText) + 16_000) / 0.9);
  return { ...model, contextWindow: input + ANSWER_TOKENS, maxTokens: ANSWER_TOKENS };
}
