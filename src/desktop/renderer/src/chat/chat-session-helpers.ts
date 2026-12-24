import type { Ref } from "vue";

import { latestNewAssistantMessageId } from "@desktop/artifact-anchor";
import type {
  ApprovalResultArtifact,
  ChatMessage,
  ConversationDetail,
  DesktopApprovalRequest,
  MessageAttachment,
} from "@desktop/types";
import type { ToolRun } from "./tool-run-state";
import type { useJdArtifacts } from "./use-jd-artifacts";
import type { useMatchReports } from "./use-match-reports";

/** Not when the message has to change first: a reference that went stale fails the same way again. */
export function retryHelps(error: string): boolean {
  return !error.includes("移除引用");
}

/** The last message when no complete answer followed it: what the model had written may stand below. */
export function unansweredMessage(conversation: ConversationDetail | undefined): ChatMessage | undefined {
  const last = conversation?.messages.filter((message) => !message.unfinished).at(-1);
  return last?.role === "user" ? last : undefined;
}

/** The answer to the last request already says the resume can be used, so the card below need not repeat it. */
export function saidUsable(messages: readonly Pick<ChatMessage, "role" | "content">[]): boolean {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const { role, content } = messages[index]!;
    if (role === "user") return false;
    if (role === "assistant" && content.includes("简历可以使用")) return true;
  }
  return false;
}

/** Below the message the card belonged to; the saved conversation brings the same line back later. */
export function showApprovalResult(
  conversation: ConversationDetail | undefined, result: ApprovalResultArtifact,
): void {
  if (!conversation || conversation.approvalResults?.some((item) => item.requestId === result.requestId)) return;
  const anchorMessageId = conversation.messages.at(-1)?.id;
  conversation.approvalResults = [...conversation.approvalResults ?? [],
    { ...result, ...(anchorMessageId ? { anchorMessageId } : {}) }];
}

export function optimisticUserMessage(
  text: string,
  attachments?: MessageAttachment[],
): ChatMessage {
  return {
    id: `pending-${crypto.randomUUID()}`,
    role: "user",
    content: text,
    createdAt: new Date().toISOString(),
    ...(attachments?.length ? { attachments } : {}),
  };
}

export function createRunStateReset(state: {
  streamingText: Ref<string>;
  toolRuns: Ref<ToolRun[]>;
  runError: Ref<string | undefined>;
  pendingApproval: Ref<DesktopApprovalRequest | undefined>;
  approvalBusy: Ref<boolean>;
}) {
  const clearLiveResponse = (): void => {
    state.streamingText.value = "";
    state.toolRuns.value = [];
  };
  const clearRunState = (): void => {
    clearLiveResponse();
    state.runError.value = undefined;
    state.pendingApproval.value = undefined;
    state.approvalBusy.value = false;
  };
  return { clearLiveResponse, clearRunState };
}

/**
 * The last message of the turn a card was created in, when a later request
 * followed. Such a card is left over from a failed or unwatched run and must
 * not move to the newest reply. Undefined while its turn is still the last one.
 */
export function endOfEarlierTurn(messages: ChatMessage[], createdAt: string): string | undefined {
  const created = Date.parse(createdAt);
  const nextRequest = messages.findIndex((message) =>
    message.role === "user" && Date.parse(message.createdAt) > created);
  return messages[nextRequest - 1]?.id;
}

export function createArtifactAnchorer(
  current: Ref<ConversationDetail | undefined>,
  jd: ReturnType<typeof useJdArtifacts>,
  match: ReturnType<typeof useMatchReports>,
) {
  return (
    conversationId: string,
    previousMessageIds: ReadonlySet<string>,
  ): void => {
    if (!current.value || current.value.id !== conversationId) return;
    const { messages } = current.value;
    const newestReply = latestNewAssistantMessageId(messages, previousMessageIds);
    // A page loaded after the job was prepared has no card of it to mark as saved.
    for (const card of current.value.jdArtifacts ?? []) jd.add(conversationId, { ...card });
    jd.anchorPending(conversationId, newestReply, messages);
    match.anchorPending(conversationId, newestReply, messages);
  };
}
