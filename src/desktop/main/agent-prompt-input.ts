import type { AgentPromptInput, ResumeChatReference } from "../shared/types.js";

/**
 * Renderer prompts never select an agent domain.  Keep the allowlist explicit
 * so stale or hostile renderer payloads cannot smuggle a context authority
 * through IPC; managed task context is derived by the host controller.
 */
export function sanitizeAgentPromptInput(input: AgentPromptInput): AgentPromptInput {
  return {
    conversationId: input.conversationId,
    text: input.text,
    ...(input.resumeReference ? { resumeReference: checkedReference(input.resumeReference) } : {}),
    ...(input.jdReference ? { jdReference: input.jdReference } : {}),
    ...(input.retry === true ? { retry: true } : {}),
    ...(input.usageContext ? { usageContext: input.usageContext } : {}),
  };
}

/** The only extra request a reference may carry, and only for a whole local draft. */
function checkedReference(reference: ResumeChatReference): ResumeChatReference {
  const { request, ...rest } = reference;
  return request === "polish_layout" && rest.source !== "cloud" && rest.targetType === "resume"
    ? { ...rest, request } : rest;
}
