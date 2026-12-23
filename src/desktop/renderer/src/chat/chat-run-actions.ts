import type { Ref } from "vue";

import type {
  ChatMessage,
  ConversationDetail,
  ConversationSummary,
  DesktopApprovalDecision,
  DesktopApprovalRequest,
  JdChatReference,
  MessageAttachment,
  ResumeChatReference,
} from "@desktop/types";
import { isInterruptedRunError } from "../../../../agent/agent-errors.js";
import { desktopApi } from "../lib/desktop-api";
import type { useResumeWorkspace } from "../resume-workspace/use-resume-workspace";
import { plainJdChatReference, plainResumeChatReference } from
  "./chat-reference-payload";
import { optimisticUserMessage, unansweredMessage } from "./chat-session-helpers";
import { desktopErrorMessage } from "./desktop-error-message";
import { pausedTaskOf } from "./paused-task-of-chat";
import { startApprovedAgentTask } from "./start-approved-agent-task";
import { WAITING_RUN, type ToolRun } from "./tool-run-state";

interface ChatRunState {
  conversations: Ref<ConversationSummary[]>;
  current: Ref<ConversationDetail | undefined>;
  running: Ref<boolean>;
  streamingText: Ref<string>;
  runError: Ref<string | undefined>;
  toolRuns: Ref<ToolRun[]>;
  pendingApproval: Ref<DesktopApprovalRequest | undefined>;
  approvalBusy: Ref<boolean>;
  resumeWorkspace: ReturnType<typeof useResumeWorkspace>;
  anchorResponseArtifacts(conversationId: string, previous: ReadonlySet<string>): void;
  clearLiveResponse(): void;
  refreshConversationList(): Promise<void>;
  /** Shows the card the conversation still waits for, if any. */
  refreshCard(conversationId: string): Promise<void>;
}

interface SentMessage {
  text: string;
  resumeReference?: ResumeChatReference | undefined;
  jdReference?: JdChatReference | undefined;
  retry?: boolean;
}

/**
 * Prompt and approval IPC. `running` is cleared by run.completed before the
 * prompt IPC settles and approvals never set it, so the user may already be on
 * another conversation when an answer lands: answers only touch the view while
 * their conversation is still shown, and each conversation stays "in flight"
 * until its IPC settles.
 */
export function createChatRunActions(state: ChatRunState) {
  const inFlight = new Map<string, number>();
  let lastSent: SentMessage & { conversationId: string } | undefined;
  const shown = (id: string) => state.current.value?.id === id;
  // With no conversation shown (the saved data is closed), the view's run state is reset too.
  const ownsView = (id: string) => !state.current.value || shown(id);
  function hold(id: string): void { inFlight.set(id, (inFlight.get(id) ?? 0) + 1); }
  function settle(id: string): void {
    const left = (inFlight.get(id) ?? 1) - 1;
    if (left > 0) inFlight.set(id, left);
    else inFlight.delete(id);
  }

  /**
   * The failed message is saved, so the list has to show it: a stale entry still
   * looks empty and would be offered again as the "new" conversation.
   */
  async function showFailure(conversationId: string, error: unknown): Promise<void> {
    const reason = desktopErrorMessage(error);
    if (shown(conversationId)) state.runError.value = reason;
    await state.refreshConversationList().catch(() => undefined);
    if (shown(conversationId)) void showWritten(conversationId);
    const draftKept = state.conversations.value.some((item) =>
      item.id === conversationId && item.activeResumeArtifactId);
    if (draftKept && isInterruptedRunError(reason) &&
      shown(conversationId) && state.runError.value === reason) {
      state.runError.value = `${reason}\n已保留最近一次有效草稿。`;
    }
  }

  /** What the model had written when it failed is saved below the message. Nothing waits for it. */
  async function showWritten(conversationId: string): Promise<void> {
    const saved = await desktopApi.conversations.get(conversationId).catch(() => undefined);
    const written = saved?.messages.at(-1);
    const conversation = shown(conversationId) ? state.current.value : undefined;
    if (written?.unfinished && state.runError.value && conversation?.messages.at(-1)?.role === "user") {
      conversation.messages.push(written);
    }
  }

  async function send(
    text: string,
    resumeReference?: ResumeChatReference,
    jdReference?: JdChatReference,
    attachments?: MessageAttachment[],
  ): Promise<void> {
    const conversation = idleConversation();
    if (!conversation) return;
    lastSent = { conversationId: conversation.id, text, resumeReference, jdReference };
    const previousMessageIds = new Set(conversation.messages.map((message) => message.id));
    conversation.messages.push(optimisticUserMessage(text, attachments));
    await ask(conversation.id, previousMessageIds, lastSent);
  }

  /** Sends the last message again when its run failed. The conversation keeps one copy of it. */
  async function retry(): Promise<void> {
    const conversation = idleConversation();
    const last = unansweredMessage(conversation);
    if (!conversation || !last) return;
    conversation.messages = conversation.messages.slice(0, conversation.messages.indexOf(last) + 1);
    const same = lastSent?.conversationId === conversation.id && lastSent.text === last.content;
    await ask(conversation.id, new Set(conversation.messages.map((message) => message.id)), {
      ...(same ? lastSent : {}), text: last.content, retry: true,
    });
  }

  /** Lets the task that was stopped in this chat run on, as on the task page. False: there is none. */
  async function resumeTask(): Promise<boolean> {
    const conversation = idleConversation();
    // A busy chat takes no second start. Held before the lookup, so a second click finds it busy.
    if (!conversation) return true;
    hold(conversation.id);
    const task = await pausedTaskOf(desktopApi, conversation).catch(() => undefined);
    if (!task) { settle(conversation.id); return false; }
    state.runError.value = undefined;
    try {
      await desktopApi.agentTasks.resume(task.id);
      const ended = await desktopApi.conversations.get(task.conversationId);
      if (shown(task.conversationId)) {
        state.current.value = ended;
        state.clearLiveResponse();
      }
    } catch (error: unknown) {
      await showFailure(task.conversationId, error);
    } finally {
      settle(task.conversationId);
    }
    return true;
  }

  /** The resume part a sent message was about; known until the app closes. */
  function referenceOf(message: ChatMessage): ResumeChatReference | undefined {
    const same = lastSent?.conversationId === state.current.value?.id && lastSent?.text === message.content;
    return same ? lastSent?.resumeReference : undefined;
  }

  /** A card that waited and then needed no answer from the model never reports a run. */
  function endWaiting(id: string): void {
    const others = state.toolRuns.value.filter(({ callId }) => callId !== WAITING_RUN);
    if (!shown(id) || others.length === state.toolRuns.value.length) return;
    state.toolRuns.value = others;
    state.running.value = false;
  }

  function idleConversation(): ConversationDetail | undefined {
    const conversation = state.current.value;
    return conversation && !state.running.value && !inFlight.has(conversation.id) ? conversation : undefined;
  }

  async function ask(
    conversationId: string,
    previousMessageIds: ReadonlySet<string>,
    { text, resumeReference, jdReference, retry }: SentMessage,
  ): Promise<void> {
    state.running.value = true;
    state.streamingText.value = "";
    state.runError.value = undefined;
    state.toolRuns.value = [];
    state.pendingApproval.value = undefined;
    hold(conversationId);
    try {
      const answer = await desktopApi.agent.prompt({
        conversationId,
        text,
        ...(resumeReference ? {
          resumeReference: plainResumeChatReference(resumeReference),
        } : {}),
        ...(jdReference ? { jdReference: plainJdChatReference(jdReference) } : {}),
        ...(retry ? { retry } : {}),
      });
      if (shown(conversationId)) {
        state.current.value = answer;
        // The answer is the last word: a guard may stop a run whose work was already done.
        state.runError.value = undefined;
        state.anchorResponseArtifacts(conversationId, previousMessageIds);
        state.clearLiveResponse();
      }
      await state.refreshConversationList();
      if (shown(conversationId)) await state.resumeWorkspace.refreshActive();
    } catch (error: unknown) {
      await showFailure(conversationId, error);
    } finally {
      // A message does not decide on a card that waited before it.
      await state.refreshCard(conversationId);
      settle(conversationId);
      if (ownsView(conversationId)) state.running.value = false;
    }
  }

  async function resolveApproval(decision: DesktopApprovalDecision): Promise<void> {
    const conversation = state.current.value;
    const approval = state.pendingApproval.value;
    if (!conversation || !approval) return;
    const conversationId = conversation.id;
    const previousMessageIds = new Set(conversation.messages.map((message) => message.id));
    state.approvalBusy.value = true;
    hold(conversationId);
    try {
      const answer = await desktopApi.agent.resolveApproval({
        conversationId,
        requestId: approval.id,
        decision: JSON.parse(JSON.stringify(decision)),
      }).finally(() => endWaiting(conversationId));
      if (shown(conversationId)) {
        state.current.value = answer;
        state.anchorResponseArtifacts(conversationId, previousMessageIds);
        state.clearLiveResponse();
      }
      await state.refreshConversationList();
      if (decision.type === "accept" && approval.actionType === "agent_task.provision") {
        const started = await startApprovedAgentTask(desktopApi, conversationId, approval,
          (error) => showFailure(conversationId, error));
        if (shown(conversationId)) {
          state.current.value = started;
          state.clearLiveResponse();
        }
      }
    } catch (error: unknown) {
      await showFailure(conversationId, error);
    } finally {
      await state.refreshCard(conversationId);
      settle(conversationId);
      if (ownsView(conversationId)) state.approvalBusy.value = false;
    }
  }

  return {
    send,
    retry,
    resumeTask,
    referenceOf,
    resolveApproval,
    /** True while a prompt or approval IPC for the conversation has not settled. */
    inFlight: (conversationId: string) => inFlight.has(conversationId),
  };
}
