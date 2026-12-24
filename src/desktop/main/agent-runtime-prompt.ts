import type { AgentMessage } from "@earendil-works/pi-agent-core";

import { unfinishedText } from "../../agent/model-output-recovery.js";
import type {
  AgentPromptInput,
  MessageAttachment,
} from "../shared/types.js";
import { activateReferencedDraft } from "./agent-prompt-draft-activation.js";
import { createPromptMessage, keepSentMessage, messageText } from "./agent-prompt-message.js";
import type { ConversationAgentContext } from "./agent-runtime-context.js";
import { ResumeDraftService } from "./resume-drafts/resume-draft-service.js";
import { appendResumeRunFeedback, runToolWork } from "./resume-run-feedback.js";
import { resumeRunFeedbackState } from "./resume-run-feedback-state.js";
import { canonicalizeResumeBoundaryResponse } from
  "./resume-boundary-response.js";
import { isDeliverable } from "../../resume/workspace/usable-delivery.js";
import { STRATEGY_FALLBACK_MESSAGE, tailoredResumeFallbackDecision, usableDraftAnswersStop } from
  "../../resume/strategy/tailored-fallback.js";
import { requestResumeStrategyChoice } from
  "../../resume/strategy/choice-approval.js";
import { replaceFailedResumeRunWithStrategyMessage } from
  "./resume-strategy-messages.js";
import { userChangeDone } from "./user-draft-edit.js";
import { beginLayoutPolish, endLayoutPolish } from "./resume-polish-run.js";
import { resumeContinuationDecision } from "./resume-continuation.js";

export interface AgentPromptExecutionInput {
  prompt: AgentPromptInput;
  context: ConversationAgentContext;
  resumeDrafts: ResumeDraftService;
  /** 发送该消息时会话的附件快照；随用户消息在运行开始前保存并绑定。 */
  pendingAttachments: MessageAttachment[];
}

export interface AgentPromptExecutionResult {
  /** 本次 prompt 结束后的完整 transcript，由调用方统一持久化。 */
  messages: AgentMessage[];
}

export async function executeAgentPrompt(
  input: AgentPromptExecutionInput,
): Promise<AgentPromptExecutionResult> {
  const { prompt, context } = input;
  const message = context.sentMessage ?? createPromptMessage(prompt, input.pendingAttachments);
  delete context.blockedDraft;
  const editBase =
    prompt.resumeReference && prompt.resumeReference.source !== "cloud"
      ? await activateReferencedDraft(
          context,
          input.resumeDrafts,
          prompt.resumeReference.artifactId,
        )
      : undefined;
  if (context.blockedDraft) {
    // Nothing for the model to do: the card says what changed and offers the way on.
    keepSentMessage(context);
    return { messages: context.agent.getMessages() };
  }
  if (editBase) {
    context.activeEdit = {
      artifactId: editBase.artifactId,
      base: structuredClone(editBase.workspace),
      summary: `AI 修改：${prompt.resumeReference?.label ?? "简历内容"}`,
    };
  }
  const polishing = prompt.resumeReference?.request === "polish_layout" && beginLayoutPolish(context);
  // pi-agent-core owns the complete model -> tool -> model loop. A real user
  // message maps to exactly one prompt; the host never injects phase prompts
  // or re-prompts a half-finished resume workspace.
  context.currentUserMessage.timestamp = message.timestamp;
  context.currentUserMessage.text = prompt.text;
  context.currentUserMessage.draftEdit = editBase && !polishing ? "requested" : undefined;
  await context.refreshProfilePreferenceContext?.();
  try {
    const { role: _role, content: _content, timestamp, ...beside } = message;
    await context.agent.prompt(messageText(message), timestamp, beside);
  } finally {
    endLayoutPolish(context);
  }
  // Found again afterwards: a long run may have replaced what came before it with a summary.
  const messageStartIndex = Math.max(0, context.agent.getMessages().findIndex((item) =>
    item.role === "user" && item.timestamp === message.timestamp));
  const runStopError = context.agent.runStopError;
  const proposed = context.workspaceStore.latest();
  const continuationDecision = proposed
    ? resumeContinuationDecision({ workspace: proposed })
    : undefined;
  const stopReason = context.agent.runGuardStopReason;
  if (runStopError && stopReason && proposed && continuationDecision?.action === "stop" &&
    (!isDeliverable(proposed) ||
      usableDraftAnswersStop(proposed, stopReason, runToolWork(context.agent.getMessages()) !== "other"))) {
    const terminalMessages = canonicalizeResumeBoundaryResponse(
      context.agent.getMessages(),
      proposed,
      messageStartIndex,
    );
    const messagesWithFeedback = appendResumeRunFeedback({
      messages: terminalMessages,
      userText: prompt.text,
      state: resumeRunFeedbackState(proposed, editBase?.workspace, editBase?.contactUpdated, polishing),
    });
    if (editBase && proposed && proposed.revision !== editBase.workspace.revision) {
      await input.resumeDrafts.proposeChange({
        artifactId: editBase.artifactId,
        base: editBase.workspace,
        proposed,
        summary: context.activeEdit?.summary ?? "AI 修改简历内容",
      });
    }
    context.agent.replaceMessages(messagesWithFeedback);
    return { messages: messagesWithFeedback };
  }
  const strategyFallback = tailoredResumeFallbackDecision(
    proposed,
    context.agent.runGuardStopReason,
  );
  if (runStopError && proposed && strategyFallback) {
    await requestResumeStrategyChoice(
      context.approvalManager,
      proposed,
      strategyFallback,
    );
    const messages = replaceFailedResumeRunWithStrategyMessage(
      context.agent.getMessages(),
      STRATEGY_FALLBACK_MESSAGE,
    );
    context.agent.replaceMessages(messages);
    return { messages };
  }
  if (runStopError) {
    discardFailedRunMessages(context);
    throw new Error(runStopError);
  }
  const canonicalMessages = canonicalizeResumeBoundaryResponse(
    context.agent.getMessages(),
    proposed,
    messageStartIndex,
    userChangeDone(context.currentUserMessage),
  );
  context.agent.replaceMessages(canonicalMessages);
  if (editBase && proposed && proposed.revision !== editBase.workspace.revision) {
    await input.resumeDrafts.proposeChange({
      artifactId: editBase.artifactId,
      base: editBase.workspace,
      proposed,
      summary: context.activeEdit?.summary ?? "AI 修改简历内容",
    });
  }
  const messagesWithFeedback = appendResumeRunFeedback({
    messages: canonicalMessages,
    userText: prompt.text,
    stopped: context.agent.runSignal?.aborted === true,
    state: resumeRunFeedbackState(proposed, editBase?.workspace, editBase?.contactUpdated, polishing),
  });
  context.agent.replaceMessages(messagesWithFeedback);
  return { messages: messagesWithFeedback };
}
/** Only the text of the answer that broke off stays; "error" keeps it out of the next request. */
function discardFailedRunMessages(
  context: ConversationAgentContext,
): void {
  const messages = context.agent.getMessages();
  const lastUserIndex = messages.findLastIndex((message) => message.role === "user");
  if (lastUserIndex < 0) return;
  const last = messages.at(-1);
  const written = last?.role === "assistant" && last.stopReason === "error" ? unfinishedText(last) : [];
  const { errorMessage: _error, ...answer } = last as Extract<AgentMessage, { role: "assistant" }>;
  context.agent.replaceMessages([...messages.slice(0, lastUserIndex + 1),
    ...(written.length > 0 ? [{ ...answer, content: written }] : [])]);
}


/**
 * Runs a follow-up prompt produced by an approval decision. The agent core
 * rejects prompts while its previous run is still settling; that race is
 * benign (the follow-up is an enhancement), so skip it instead of surfacing
 * the raw error.
 */
export async function runContinuationPrompt(
  run: () => Promise<unknown>,
): Promise<void> {
  try {
    await run();
  } catch (error: unknown) {
    if (!(error instanceof Error) || !/already processing/iu.test(error.message)) {
      throw error;
    }
  }
}
