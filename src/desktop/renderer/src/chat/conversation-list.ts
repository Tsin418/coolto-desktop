import type { ConversationSummary } from "../../../shared/types.js";
import { translate } from "../i18n/locale.js";

export const UNTITLED_CONVERSATION = "新对话";
/** Titles the app gives; any other title is the user's own text. */
const APP_TITLES = new Set([UNTITLED_CONVERSATION, "开始使用 Coolto"]);

export function conversationTitle(title: string): string {
  return APP_TITLES.has(title) ? translate(title) : title;
}

export function findReusableEmptyConversation(
  conversations: ConversationSummary[],
  excludedConversationId?: string,
): ConversationSummary | undefined {
  return conversations.find(
    (conversation) =>
      conversation.id !== excludedConversationId &&
      conversation.title === UNTITLED_CONVERSATION &&
      conversation.messageCount === 0 &&
      !conversation.activeResumeArtifactId,
  );
}
