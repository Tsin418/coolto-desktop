import { reactive, type Ref } from "vue";

import type {
  ConversationDetail,
  ConversationSummary,
  DesktopApprovalRequest,
} from "@desktop/types";
import { isInterruptedRunError } from "../../../../agent/agent-errors.js";
import { desktopApi } from "../lib/desktop-api";
import type { useResumeWorkspace } from "../resume-workspace/use-resume-workspace";
import { desktopErrorMessage } from "./desktop-error-message";
import { endOpenToolRuns, type ToolRun } from "./tool-run-state";

export interface ChatRunState {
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

export type ChatRunContext = ReturnType<typeof createChatRunContext>;

/** What prompts and approvals share: which conversation is shown, which are in flight, how a failure shows. */
export function createChatRunContext(state: ChatRunState) {
  const inFlight = reactive(new Map<string, number>());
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
    if (shown(conversationId)) {
      endOpenToolRuns(state.toolRuns.value);
      state.runError.value = reason;
    }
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

  return {
    shown,
    ownsView,
    hold,
    settle,
    showFailure,
    inFlight: (id: string) => inFlight.has(id),
  };
}
