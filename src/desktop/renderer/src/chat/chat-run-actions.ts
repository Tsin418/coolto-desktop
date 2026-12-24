import { computed } from "vue";

import type {
  ChatMessage,
  ConversationDetail,
  JdChatReference,
  MessageAttachment,
  ResumeChatReference,
} from "@desktop/types";
import { desktopApi } from "../lib/desktop-api";
import { createChatApprovalAction } from "./chat-approval-action";
import { plainJdChatReference, plainResumeChatReference } from
  "./chat-reference-payload";
import { createChatRunContext, type ChatRunState } from "./chat-run-context";
import { optimisticUserMessage, unansweredMessage } from "./chat-session-helpers";
import { pausedTaskOf } from "./paused-task-of-chat";
import { shownFor, takeTicket, wholeRequest } from "./request-label";

interface SentMessage {
  text: string;
  resumeReference?: ResumeChatReference | undefined;
  jdReference?: JdChatReference | undefined;
  retry?: boolean;
}

/** What the chat shows for a sent text. */
const lineOf = (text: string): string => shownFor(text)?.text ?? text;

/**
 * Prompt and approval IPC. `running` is cleared by run.completed before the
 * prompt IPC settles and approvals never set it, so the user may already be on
 * another conversation when an answer lands: answers only touch the view while
 * their conversation is still shown, and each conversation stays "in flight"
 * until its IPC settles.
 */
export function createChatRunActions(state: ChatRunState) {
  const context = createChatRunContext(state);
  const { shown, ownsView, hold, settle, showFailure, inFlight } = context;
  let lastSent: SentMessage & { conversationId: string } | undefined;

  /** False: the chat takes no message now, and nothing was sent. */
  async function send(
    text: string,
    resumeReference?: ResumeChatReference,
    jdReference?: JdChatReference,
    attachments?: MessageAttachment[],
  ): Promise<boolean> {
    const conversation = idleConversation();
    if (!conversation) return false;
    lastSent = { conversationId: conversation.id, text, resumeReference, jdReference };
    const previousMessageIds = new Set(conversation.messages.map((message) => message.id));
    conversation.messages.push(optimisticUserMessage(shownFor(text)?.text ?? text, attachments));
    await ask(conversation.id, previousMessageIds, lastSent);
    return true;
  }

  /** Sends the last message again when its run failed. The conversation keeps one copy of it. */
  async function retry(): Promise<boolean> {
    const conversation = idleConversation();
    const last = unansweredMessage(conversation);
    if (!conversation || !last) return false;
    conversation.messages = conversation.messages.slice(0, conversation.messages.indexOf(last) + 1);
    const same = lastSent?.conversationId === conversation.id && lineOf(lastSent.text) === last.content;
    await ask(conversation.id, new Set(conversation.messages.map((message) => message.id)), {
      ...(same ? lastSent! : { text: wholeRequest(last) }), retry: true,
    });
    return true;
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
    const same = lastSent?.conversationId === state.current.value?.id && lineOf(lastSent?.text ?? "") === message.content;
    return same ? lastSent?.resumeReference : undefined;
  }

  function idleConversation(): ConversationDetail | undefined {
    const conversation = state.current.value;
    return conversation && !state.running.value && !inFlight(conversation.id) ? conversation : undefined;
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
      const label = shownFor(text);
      const fillTicket = takeTicket(text);
      const answer = await desktopApi.agent.prompt({
        conversationId,
        text,
        ...(resumeReference ? {
          resumeReference: plainResumeChatReference(resumeReference),
        } : {}),
        ...(jdReference ? { jdReference: plainJdChatReference(jdReference) } : {}),
        ...(retry ? { retry } : {}),
        ...(fillTicket ? { fillTicket } : {}),
        ...(label ? { shown: { ...label } } : {}),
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

  return {
    send,
    retry,
    resumeTask,
    referenceOf,
    resolveApproval: createChatApprovalAction(state, context),
    /** True while a prompt or approval IPC for the conversation has not settled. */
    inFlight,
    /** The open chat takes no message yet: longer than `running`, which ends with the text of the answer. */
    answering: computed(() => state.running.value || inFlight(state.current.value?.id ?? "")),
  };
}
