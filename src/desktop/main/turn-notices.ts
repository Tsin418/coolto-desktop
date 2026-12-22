import type { ConversationAgentContext } from "./agent-runtime-context.js";
import type { ConversationStore } from "./conversation-store.js";
import { outdatedMatchReportNotice } from "./match-report-notice.js";
import { preferenceNotice } from "./preference/preference-notice.js";

/** What the host adds to the user's message for the model; the chat never shows it. */
export async function turnNotices(
  context: ConversationAgentContext,
  conversationId: string,
  conversations: Pick<ConversationStore, "get">,
): Promise<string> {
  const transcript = context.agent.getMessages();
  return (await Promise.all([
    outdatedMatchReportNotice(conversations, conversationId, transcript),
    preferenceNotice(context, conversationId, transcript),
  ])).join("");
}
