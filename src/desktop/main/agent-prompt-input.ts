import type { AgentPromptInput, JdChatReference, ResumeChatReference } from "../shared/types.js";

const JD_ID = /^[\w-]{1,100}$/u;
const JOB_ACTIONS: readonly unknown[] = ["generate", "match", "discuss"];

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
    ...(input.jdReference ? { jdReference: jobReference(input.jdReference) } : {}),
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

/** The ID goes into the prompt as it is, so only what an ID looks like gets through. */
function jobReference({ jdId, title, action }: JdChatReference): JdChatReference {
  if (typeof jdId !== "string" || !JD_ID.test(jdId) || typeof title !== "string" || !JOB_ACTIONS.includes(action)) {
    throw new Error("岗位引用无效，请重新选择岗位");
  }
  return { jdId, title: title.slice(0, 300), action };
}
