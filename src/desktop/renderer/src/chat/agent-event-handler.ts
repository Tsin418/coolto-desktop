import type { Ref } from "vue";

import type {
  ConversationDetail,
  DesktopAgentEvent,
  DesktopApprovalRequest,
} from "@desktop/types";
import { appendVisibleAssistantDelta } from "../../../../agent/user-visible-text.js";
import { completeToolRun, endOpenToolRuns, WAITING_RUN, type ToolRun } from "./tool-run-state";
import { showApprovalResult } from "./chat-session-helpers";
import { translate } from "../i18n/locale";
import { desktopErrorMessage } from "./desktop-error-message";
import {
  completedToolProgressLabel,
  startedToolProgressLabel,
} from "./resume-progress-label";
import type { useResumeWorkspace } from "../resume-workspace/use-resume-workspace";
import type { useJdArtifacts } from "./use-jd-artifacts";
import type { useMatchReports } from "./use-match-reports";

interface AgentEventState {
  current: Ref<ConversationDetail | undefined>;
  running: Ref<boolean>;
  streamingText: Ref<string>;
  runError: Ref<string | undefined>;
  toolRuns: Ref<ToolRun[]>;
  pendingApproval: Ref<DesktopApprovalRequest | undefined>;
  approvalBusy: Ref<boolean>;
  approvalByConversation: Map<string, DesktopApprovalRequest>;
  jd: ReturnType<typeof useJdArtifacts>;
  match: ReturnType<typeof useMatchReports>;
  resumeWorkspace: ReturnType<typeof useResumeWorkspace>;
}

export function createAgentEventHandler(state: AgentEventState) {
  return (conversationId: string, event: DesktopAgentEvent): void => {
    if (event.type === "approval.required") {
      state.approvalByConversation.set(conversationId, event.request);
      if (conversationId === state.current.value?.id) {
        state.pendingApproval.value = event.request;
      }
      return;
    }
    if (event.type === "approval.resolved") {
      state.approvalByConversation.delete(conversationId);
      if (
        conversationId === state.current.value?.id &&
        state.pendingApproval.value?.id === event.requestId
      ) {
        state.pendingApproval.value = undefined;
      }
      if (event.decision === "reject") {
        state.jd.updateStatus(conversationId, event.requestId, "rejected");
      } else if (event.decision !== "accept") {
        state.jd.withdraw(conversationId, event.requestId);
      }
      return;
    }
    if (event.type === "jd.proposal.created") {
      state.jd.add(conversationId, event.data);
      return;
    }
    if (event.type === "jd.saved") {
      state.jd.updateStatus(
        conversationId,
        event.approvalRequestId,
        "saved",
        event.jdId,
      );
      return;
    }
    if (event.type === "match.report.created") {
      state.match.add(conversationId, event.data);
      return;
    }
    if (event.type === "approval.executing") {
      if (state.pendingApproval.value?.id === event.requestId) {
        state.approvalBusy.value = true;
      }
      return;
    }
    // A save that failed leaves no card to decide on; the line of the result says why.
    if (event.type === "approval.failed") state.jd.withdraw(conversationId, event.requestId);
    if (event.type === "approval.completed") {
      if (state.pendingApproval.value?.id === event.requestId) {
        state.approvalBusy.value = false;
      }
      const details = event.details as { jdId?: string } | undefined;
      if (details?.jdId) {
        state.jd.updateStatus(
          conversationId,
          event.requestId,
          "saved",
          details.jdId,
        );
      }
      return;
    }
    if (conversationId !== state.current.value?.id) return;
    if (event.type === "tool.started") {
      state.streamingText.value = "";
    }
    handleCurrentConversationEvent(state, event);
  };
}

function handleCurrentConversationEvent(
  state: AgentEventState,
  event: DesktopAgentEvent,
): void {
  switch (event.type) {
    case "run.waiting":
      // An accepted card waits as well: without this it had no Stop button.
      state.running.value = true;
      state.toolRuns.value = [{ callId: WAITING_RUN, name: WAITING_RUN, status: "running",
        progressLabel: translate("另一个对话正在回复，完成后会接着处理这里。不想等可以点停止。") }];
      return;
    case "run.started":
      state.toolRuns.value = state.toolRuns.value.filter(({ callId }) => callId !== WAITING_RUN);
      state.running.value = true;
      state.runError.value = undefined;
      // Also a second try after a dropped connection, which writes the answer from the start.
      state.streamingText.value = "";
      return;
    case "message.delta":
      state.streamingText.value = appendVisibleAssistantDelta(
        state.streamingText.value,
        event.text,
      );
      return;
    case "assistant.notice":
      state.current.value?.messages.push(event.message);
      return;
    case "tool.started": {
      const argumentsValue = event.arguments as { label?: string } | undefined;
      state.toolRuns.value.push({
        callId: event.callId,
        name: event.name,
        ...(argumentsValue?.label ? { label: argumentsValue.label } : {}),
        status: "running",
        ...progressLabel(startedToolProgressLabel(event.name, event.arguments)),
      });
      return;
    }
    case "tool.completed": {
      completeToolRun(state.toolRuns.value, {
        ...event,
        ...progressLabel(completedToolProgressLabel(event.progress)),
      });
      return;
    }
    case "resume.draft.updated":
      void state.resumeWorkspace.openDraft(event.artifactId);
      return;
    case "resume.draft.saving":
      state.resumeWorkspace.markLocalSaving(event.replacePreview);
      return;
    case "resume.draft.save-failed":
      state.resumeWorkspace.markLocalSaveFailed(event.message);
      return;
    case "approval.failed":
      state.approvalBusy.value = false;
      return;
    case "approval.result":
      showApprovalResult(state.current.value, event.data);
      return;
    case "run.failed":
      endOpenToolRuns(state.toolRuns.value);
      state.approvalBusy.value = false;
      state.streamingText.value = "";
      state.runError.value = desktopErrorMessage(event.message);
      state.running.value = false;
      return;
    case "run.completed":
      state.running.value = false;
      return;
    default:
      return;
  }
}

function progressLabel(value: string | undefined) {
  return value ? { progressLabel: value } : {};
}
