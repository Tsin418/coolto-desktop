import type { DesktopApprovalDecision } from "@desktop/types";
import { desktopApi } from "../lib/desktop-api";
import type { ChatRunContext, ChatRunState } from "./chat-run-context";
import { startApprovedAgentTask } from "./start-approved-agent-task";
import { WAITING_RUN } from "./tool-run-state";

/** The answer to a card. It follows the rules of `createChatRunActions` for a conversation left meanwhile. */
export function createChatApprovalAction(state: ChatRunState, context: ChatRunContext) {
  const { shown, ownsView, hold, settle, showFailure } = context;

  /** A card that waited and then needed no answer from the model never reports a run. */
  function endWaiting(id: string): void {
    const others = state.toolRuns.value.filter(({ callId }) => callId !== WAITING_RUN);
    if (!shown(id) || others.length === state.toolRuns.value.length) return;
    state.toolRuns.value = others;
    state.running.value = false;
  }

  return async function resolveApproval(decision: DesktopApprovalDecision): Promise<void> {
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
  };
}
