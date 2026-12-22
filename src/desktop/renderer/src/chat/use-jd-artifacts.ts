import { ref } from "vue";

import type { ChatMessage, JdArtifactData } from "@desktop/types";
import { anchorUnassigned } from "@desktop/artifact-anchor";
import { endOfEarlierTurn } from "./chat-session-helpers";

export function useJdArtifacts() {
  const jdArtifacts = ref<JdArtifactData[]>([]);
  const activeJd = ref<JdArtifactData>();
  const byConversation = new Map<string, JdArtifactData[]>();

  function add(conversationId: string, data: JdArtifactData): void {
    const list = byConversation.get(conversationId) ?? [];
    const existing = list.findIndex((j) => j.proposalId === data.proposalId);
    // A stored card knows its place in the conversation; one still in memory may not.
    if (existing >= 0) list[existing] = { ...list[existing], ...data };
    else list.push(data);
    byConversation.set(conversationId, list);
    return syncView(conversationId);
  }

  function updateStatus(
    conversationId: string,
    approvalRequestId: string,
    status: JdArtifactData["status"],
    jdId?: string,
  ): void {
    const list = byConversation.get(conversationId);
    const index = list?.findIndex(
      (item) => item.approvalRequestId === approvalRequestId,
    );
    if (!list || index === undefined || index < 0) return;
    const item = list[index];
    if (!item) return;
    const updated: JdArtifactData = {
      ...item,
      status,
      ...(jdId ? { jdId } : {}),
    };
    list[index] = updated;
    byConversation.set(conversationId, list);
    syncView(conversationId);
    if (activeJd.value?.approvalRequestId === approvalRequestId) {
      activeJd.value = { ...updated };
    }
  }

  /** The user asked for something else instead: nothing waits for a decision on this card any more. */
  function withdraw(conversationId: string, approvalRequestId: string): void {
    const list = byConversation.get(conversationId) ?? [];
    byConversation.set(conversationId, list.filter((item) =>
      item.approvalRequestId !== approvalRequestId || item.status !== "pending"));
    if (activeJd.value?.approvalRequestId === approvalRequestId) activeJd.value = undefined;
    syncView(conversationId);
  }

  function openDetail(proposalId: string): void {
    const found = jdArtifacts.value.find((j) => j.proposalId === proposalId);
    if (found) activeJd.value = { ...found };
  }

  function anchorPending(
    conversationId: string,
    newestReply?: string,
    messages: ChatMessage[] = [],
  ): void {
    const list = byConversation.get(conversationId);
    if (!list) return;
    for (const item of list) {
      anchorUnassigned([item], endOfEarlierTurn(messages, item.createdAt) ?? newestReply);
    }
    syncView(conversationId);
  }

  let activeConversationId: string | undefined;

  /** `saved`: the cards stored with the conversation, all there is after a relaunch. */
  function switchConversation(
    conversationId: string | undefined,
    saved: readonly JdArtifactData[] = [],
  ): void {
    activeConversationId = conversationId;
    if (conversationId) for (const card of saved) add(conversationId, { ...card });
    jdArtifacts.value = conversationId
      ? [...(byConversation.get(conversationId) ?? [])]
      : [];
    activeJd.value = undefined;
  }

  function clear(): void {
    byConversation.clear();
    jdArtifacts.value = [];
    activeJd.value = undefined;
    activeConversationId = undefined;
  }

  function syncView(conversationId: string): void {
    if (conversationId === activeConversationId) {
      jdArtifacts.value = [...(byConversation.get(conversationId) ?? [])];
    }
  }

  return {
    jdArtifacts,
    activeJd,
    add,
    updateStatus,
    withdraw,
    anchorPending,
    openDetail,
    switchConversation,
    clear,
  };
}
