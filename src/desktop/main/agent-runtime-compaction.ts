import type { ConversationAgentContext } from "./agent-runtime-context.js";
import { compactedMessages, maybeCompactAgentContext, type CompactionDependencies } from "./context-compaction.js";

/** Bounds the extra model calls of one run; after that the window limit is reported as such. */
const MAX_RUN_COMPACTIONS = 5;

export async function compactBeforeAgentPrompt(context: ConversationAgentContext): Promise<void> {
  await maybeCompactAgentContext(context.agent, {
    ...dependencies(context),
    ...(context.sentMessage ? { incoming: context.sentMessage } : {}),
  }).catch(() => false);
}

/** The same for a run whose tool results pile up. Returns the function that ends it. */
export function compactDuringAgentRun(context: ConversationAgentContext): () => void {
  let summaries = 0;
  return context.agent.compaction.bind(async (messages, signal) => {
    if (summaries >= MAX_RUN_COMPACTIONS) return undefined;
    return compactedMessages(context.agent, messages, {
      ...dependencies(context),
      currentRequest: context.sentMessage?.timestamp,
      onSummary: () => { summaries += 1; },
      ...(signal ? { signal } : {}),
    });
  });
}

function dependencies(context: ConversationAgentContext): CompactionDependencies {
  return {
    ...context.compaction,
    ...(context.profilePreferenceAuthority
      ? { profilePreferenceAuthority: context.profilePreferenceAuthority }
      : {}),
  };
}
