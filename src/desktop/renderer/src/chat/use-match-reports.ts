import { ref } from "vue";

import type { ChatMessage, MatchReportArtifactData } from "@desktop/types";
import { anchorUnassigned } from "@desktop/artifact-anchor";
import { endOfEarlierTurn } from "./chat-session-helpers";

function expiry({ expiredReason }: MatchReportArtifactData): Partial<MatchReportArtifactData> {
  return { expired: true, ...(expiredReason ? { expiredReason } : {}) };
}

export function useMatchReports() {
  const matchReports = ref<MatchReportArtifactData[]>([]);
  const activeMatchReport = ref<MatchReportArtifactData>();
  const byConversation = new Map<string, MatchReportArtifactData[]>();

  let activeConversationId: string | undefined;

  function add(conversationId: string, data: MatchReportArtifactData): void {
    const list = byConversation.get(conversationId) ?? [];
    const existing = list.findIndex((r) => r.reportId === data.reportId);
    if (existing >= 0) {
      // An update (a report that expired) keeps the card where it was first shown.
      const previous = list[existing]!;
      const anchorMessageId = data.anchorMessageId ?? previous.anchorMessageId;
      list[existing] = {
        // A conversation read just before a report expired must not bring it back.
        ...(previous.expired && !data.expired ? { ...data, ...expiry(previous) } : data),
        ...(anchorMessageId ? { anchorMessageId } : {}),
      };
    } else list.push(data);
    byConversation.set(conversationId, list);
    syncView(conversationId);
    if (activeMatchReport.value?.reportId === data.reportId) openDetail(data.reportId);
  }

  function openDetail(reportId: string): void {
    const found = matchReports.value.find((r) => r.reportId === reportId);
    if (found) activeMatchReport.value = { ...found };
  }

  function anchorPending(
    conversationId: string,
    newestReply?: string,
    messages: ChatMessage[] = [],
  ): void {
    const list = byConversation.get(conversationId);
    if (!list) return;
    for (const item of list) {
      anchorUnassigned([item], endOfEarlierTurn(messages, item.generatedAt) ?? newestReply);
    }
    syncView(conversationId);
  }

  /** `saved`: the reports stored with the conversation, all there is after a relaunch. */
  function switchConversation(
    conversationId: string | undefined,
    saved: readonly MatchReportArtifactData[] = [],
  ): void {
    activeConversationId = conversationId;
    if (conversationId) for (const report of saved) add(conversationId, { ...report });
    matchReports.value = conversationId
      ? [...(byConversation.get(conversationId) ?? [])]
      : [];
    activeMatchReport.value = undefined;
  }

  function clear(): void {
    byConversation.clear();
    matchReports.value = [];
    activeMatchReport.value = undefined;
    activeConversationId = undefined;
  }

  function syncView(conversationId: string): void {
    if (conversationId === activeConversationId) {
      matchReports.value = [...(byConversation.get(conversationId) ?? [])];
    }
  }

  return {
    matchReports,
    activeMatchReport,
    add,
    anchorPending,
    openDetail,
    switchConversation,
    clear,
  };
}
