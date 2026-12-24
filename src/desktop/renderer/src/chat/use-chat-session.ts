import { onBeforeUnmount, onMounted, ref } from "vue";

import type { ConversationDetail, ConversationSummary,
  DesktopApprovalRequest } from "@desktop/types";
import type { ToolRun } from "./tool-run-state";
import { desktopApi } from "../lib/desktop-api";
import type { useResumeWorkspace } from "../resume-workspace/use-resume-workspace";
import { findReusableEmptyConversation, UNTITLED_CONVERSATION } from "./conversation-list";
import { useJdArtifacts } from "./use-jd-artifacts";
import { useMatchReports } from "./use-match-reports";
import { createAgentEventHandler } from "./agent-event-handler";
import { createChatRunActions } from "./chat-run-actions";
import { createArtifactAnchorer, createRunStateReset } from "./chat-session-helpers";
import { desktopErrorMessage } from "./desktop-error-message";
import { refreshPendingApproval } from "./pending-approval-projection";
import { useWorkspaceStart } from "../app/use-workspace-start";

type ResumeWorkspace = ReturnType<typeof useResumeWorkspace>;

export function useChatSession(
  resumeWorkspace: ResumeWorkspace,
  /** Tells what went wrong on the page that is open; a chat is renamed and deleted from any of them. */
  report?: (message: string) => void,
) {
  const conversations = ref<ConversationSummary[]>([]);
  const current = ref<ConversationDetail>();
  const running = ref(false);
  const streamingText = ref("");
  const runError = ref<string>();
  const toolRuns = ref<ToolRun[]>([]);
  const pendingApproval = ref<DesktopApprovalRequest>();
  const approvalBusy = ref(false);
  const workspaceReady = ref(false);
  const dialog = ref<{
    mode: "rename" | "delete";
    conversation: ConversationSummary;
  }>();
  const jd = useJdArtifacts();
  const match = useMatchReports();
  const approvalByConversation = new Map<string, DesktopApprovalRequest>();
  let creatingConversation = false;
  // Bumped on every switch: a slower, older conversation load never lands.
  let selection = 0;
  let unsubscribeEvents: (() => void) | undefined;
  const { clearLiveResponse, clearRunState } = createRunStateReset({
    streamingText,
    toolRuns,
    runError,
    pendingApproval,
    approvalBusy,
  });
  const anchorResponseArtifacts = createArtifactAnchorer(current, jd, match);
  const start = useWorkspaceStart(loadConversations, clearWorkspaceState);
  const handleAgentEvent = createAgentEventHandler({
    current,
    running,
    streamingText,
    runError,
    toolRuns,
    pendingApproval,
    approvalBusy,
    approvalByConversation,
    jd,
    match,
    resumeWorkspace,
  });
  const run = createChatRunActions({
    conversations, current, running, streamingText, runError, toolRuns, pendingApproval, approvalBusy,
    resumeWorkspace, anchorResponseArtifacts, clearLiveResponse, refreshConversationList, refreshCard,
  });
  /** The run's conversation: refused for delete like select/create refuse while running. */
  const busyConversation = (id: string) =>
    run.inFlight(id) || (running.value && current.value?.id === id);
  onMounted(async () => {
    unsubscribeEvents = desktopApi.agent.onEvent(handleAgentEvent);
    await start.restore();
  });
  onBeforeUnmount(() => unsubscribeEvents?.());
  function clearWorkspaceState(): void {
    selection += 1;
    workspaceReady.value = false;
    current.value = undefined;
    conversations.value = [];
    approvalByConversation.clear();
    jd.clear();
    match.clear();
    clearRunState();
    resumeWorkspace.clear();
  }
  async function loadConversations(): Promise<void> {
    conversations.value = await desktopApi.conversations.list();
    await resumeWorkspace.loadDrafts();
    const first = conversations.value[0];
    if (first) await selectConversation(first.id);
    else await createConversation();
    workspaceReady.value = true;
  }
  async function refreshConversationList(): Promise<void> {
    conversations.value = await desktopApi.conversations.list();
    const shown = conversations.value.find(({ id }) => id === current.value?.id);
    // A task that starts from an unnamed chat gives it a name.
    if (shown && current.value?.title === UNTITLED_CONVERSATION) current.value.title = shown.title;
  }

  async function createConversation(): Promise<void> {
    if (running.value || creatingConversation) return;
    const reusable = findReusableEmptyConversation(conversations.value,
      current.value?.messages.length ? current.value.id : undefined);
    if (reusable) {
      await selectConversation(reusable.id);
      return;
    }
    creatingConversation = true;
    const request = ++selection;
    try {
      const created = await desktopApi.conversations.create();
      if (request === selection) {
        current.value = created;
        clearRunState();
        pendingApproval.value = undefined;
        jd.switchConversation(created?.id);
        match.switchConversation(created?.id);
      }
      await refreshConversationList();
    } finally {
      creatingConversation = false;
    }
  }

  const readCard = (conversationId: string) => refreshPendingApproval(conversationId,
    approvalByConversation, (id) => desktopApi.agent.pendingApprovals(id)).catch(() => undefined);

  async function refreshCard(conversationId: string): Promise<void> {
    await readCard(conversationId);
    if (current.value?.id === conversationId) {
      pendingApproval.value = approvalByConversation.get(conversationId);
    }
  }

  async function selectConversation(
    conversationId: string,
    force = false,
  ): Promise<void> {
    if (running.value) return;
    const request = ++selection;
    if (!force && current.value?.id === conversationId) return;
    // The main process knows which card waits; this page forgets it when it is loaded again.
    const [next] = await Promise.all([
      desktopApi.conversations.get(conversationId),
      readCard(conversationId),
    ]);
    if (request !== selection) return;
    current.value = next;
    clearRunState();
    pendingApproval.value = approvalByConversation.get(conversationId);
    jd.switchConversation(conversationId, next.jdArtifacts);
    match.switchConversation(conversationId, next.matchReports);
    if (force) await refreshConversationList();
  }

  function openDialog(
    mode: "rename" | "delete",
    conversation: ConversationSummary,
  ): void {
    if (mode === "delete" && busyConversation(conversation.id)) return;
    dialog.value = { mode, conversation };
  }

  async function confirmDialog(value?: string): Promise<void> {
    const active = dialog.value;
    if (!active) return;
    if (active.mode === "delete" && busyConversation(active.conversation.id)) {
      dialog.value = undefined;
      return;
    }
    try {
      if (active.mode === "rename") {
        const renamed = await desktopApi.conversations.rename({
          conversationId: active.conversation.id,
          title: value?.trim() ?? "",
        });
        if (current.value?.id === renamed.id) current.value.title = renamed.title;
      } else {
        await desktopApi.conversations.delete(active.conversation.id);
        approvalByConversation.delete(active.conversation.id);
        if (current.value?.id === active.conversation.id) current.value = undefined;
      }
    } catch (error: unknown) {
      // The main process refuses it while a scheduled task runs there.
      dialog.value = undefined;
      const reason = desktopErrorMessage(error);
      if (report) report(reason);
      else runError.value = reason;
      return;
    }
    dialog.value = undefined;
    await refreshConversationList();
    if (!current.value) {
      const next = conversations.value[0];
      if (next) await selectConversation(next.id);
      else await createConversation();
    }
  }

  return {
    ...start,
    conversations, current, running, answering: run.answering,
    streamingText, runError, toolRuns,
    pendingApproval, approvalBusy, workspaceReady,
    dialog, refreshConversationList,
    jdArtifacts: jd.jdArtifacts,
    activeJd: jd.activeJd,
    matchReports: match.matchReports,
    activeMatchReport: match.activeMatchReport,
    createConversation,
    selectConversation,
    reloadConversation: (id: string) => selectConversation(id, true),
    openDialog,
    confirmDialog,
    send: run.send,
    retry: run.retry,
    resumeTask: run.resumeTask,
    referenceOf: run.referenceOf,
    resolveApproval: run.resolveApproval,
    openJdDetail: jd.openDetail,
    openMatchDetail: match.openDetail,
  };
}
