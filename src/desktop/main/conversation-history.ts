import type { AgentMessage } from "@earendil-works/pi-agent-core";

import type { StoredConversation } from "./conversation-record.js";

/** Everything said in the conversation, including what the model context dropped. */
export function conversationTranscript(record: StoredConversation): AgentMessage[] {
  return [...(record.archivedMessages ?? []), ...record.agentMessages];
}

/**
 * Compaction replaces old messages with a summary for the model. The user must
 * still be able to read them, so messages dropped by a new summary move to the
 * archive. `agentMessages` stays exactly what the model resumes from.
 */
export function replaceConversationMessages(
  record: StoredConversation,
  messages: AgentMessage[],
): void {
  if (messages.length === 0) {
    delete record.archivedMessages;
  } else if (isNewCompaction(record.agentMessages[0], messages[0])) {
    record.archivedMessages = [
      ...(record.archivedMessages ?? []),
      ...droppedMessages(record.agentMessages, messages),
    ];
  }
  record.agentMessages = messages;
}

function isNewCompaction(
  previous: AgentMessage | undefined,
  next: AgentMessage | undefined,
): boolean {
  return next?.role === "compactionSummary" &&
    !(previous?.role === "compactionSummary" && previous.timestamp === next.timestamp);
}

/** Compared from the end: compaction keeps the most recent messages. */
function droppedMessages(previous: AgentMessage[], next: AgentMessage[]): AgentMessage[] {
  const kept = new Map<string, number>();
  for (const message of next) {
    const key = messageKey(message);
    kept.set(key, (kept.get(key) ?? 0) + 1);
  }
  return previous.filter(isConversationMessage).reverse().filter((message) => {
    const left = kept.get(messageKey(message)) ?? 0;
    if (left > 0) kept.set(messageKey(message), left - 1);
    return left === 0;
  }).reverse();
}

function messageKey(message: AgentMessage): string {
  return `${message.role}:${message.timestamp}`;
}

/** Text the user wrote or read; tool traffic and summaries are model context only. */
export function isConversationMessage(
  message: AgentMessage,
): message is Extract<AgentMessage, { role: "user" | "assistant" }> {
  if (message.role === "user") return true;
  return message.role === "assistant" && !(Array.isArray(message.content) &&
    message.content.some((part) => part?.type === "toolCall"));
}
