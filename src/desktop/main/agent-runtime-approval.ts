import type { ApprovalDecision } from "../../approvals/types.js";
import type { ConversationDetail } from "../shared/types.js";
import { buildBrowserWriteAccessContinuationPrompt, prepareBrowserWriteAccessContinuation, prepareResumeUploadContinuation } from "./browser-write-access-continuation.js";
import { announceResumeGenerationStart, buildJdContinuationPrompt, prepareJdContinuation } from "./jd-continuation.js";
import { compactDuringAgentRun } from "./agent-runtime-compaction.js";
import { AgentRuntimeEvents } from "./agent-runtime-events.js";
import { keepSentMessage, textMessage } from "./agent-prompt-message.js";
import { continuationScope } from "./agent-turn-signals.js";
import { runContinuationPrompt } from "./agent-runtime-prompt.js";
import { persistEveryTurn, saveBeforeRun, saveOutcome, type AgentRunPersistence } from "./agent-runtime-run.js";
import { continueAfterResumeAugmentation } from "./resume-augmentation-resolution.js";
import { createRunTerminalForContext } from "./agent-runtime-terminal.js";
import { isAgentRunCancelled, isEndedByStop } from "../../agent/agent-run-signal.js";
import { continueAfterResumeStrategyChoice, pendingResumeStrategyChoice } from "./resume-strategy-continuation.js";
import { activateBestAvailableGeneralResume } from "./resume-strategy-general-selection.js";
import type { ConversationAgentContext } from "./agent-runtime-context.js";
import { showUndecidedJobs } from "./undecided-jobs-card.js";
import type { ConversationRunGate } from "./conversation-run-gate.js";
import type { ConversationStore } from "./conversation-store.js";
import type { ResumeDraftService } from "./resume-drafts/resume-draft-service.js";

export async function resolveAgentApproval(options: {
  conversationId: string;
  requestId: string;
  decision: ApprovalDecision;
  getContext(conversationId: string): Promise<ConversationAgentContext>;
  runGate: ConversationRunGate;
  events: AgentRuntimeEvents;
  resumeDrafts: ResumeDraftService;
  conversations: ConversationStore;
  /** This resolution's Stop token, opened when the IPC call arrived. */
  stop: AbortSignal;
  persistence: AgentRunPersistence;
}): Promise<ConversationDetail> {
  const context = await options.getContext(options.conversationId);
  if (options.runGate.isBusyElsewhere(options.conversationId)) {
    options.events.emitWaiting(options.conversationId);
    try {
      await options.runGate.beginInTurn(options.conversationId, options.stop);
    } catch (error) {
      // The user did not want to wait: nothing was decided, and the card is still there.
      if (isAgentRunCancelled(error)) return options.conversations.get(options.conversationId);
      throw error;
    }
  } else await options.runGate.beginAfterCurrent(options.conversationId);
  // A Stop during context load or while queued still applies: never reset it.
  const isCancelRequested = () => options.stop.aborted;
  delete context.outcomeSaved;
  const unbindStop = context.agent.bindRunSignal(options.stop);
  const unsubscribePersist = persistEveryTurn(options.conversationId, context, options.persistence);
  const unbindCompaction = compactDuringAgentRun(context);
  const saveTranscript = async (cancelled: boolean) => {
    await showUndecidedJobs(context);
    return saveOutcome(context, options.persistence, () =>
      options.conversations.saveMessages(options.conversationId, context.agent.getMessages(),
        undefined, undefined, undefined, createRunTerminalForContext(context, cancelled)));
  };
  let failed = false;
  try {
    const approval = context.agent.getPendingApprovals()
      .find((request) => request.id === options.requestId);
    if (!context.agent.isRunning) {
      await context.scopeTools(...continuationScope(context.agent, options.decision, approval?.actionType));
    }
    const jdContinuation = prepareJdContinuation(
      context.agent, options.requestId, options.decision,
    );
    const writeAccessContinuation = prepareBrowserWriteAccessContinuation(
      context.agent, options.requestId, options.decision,
    );
    const resumeUploadContinuation = prepareResumeUploadContinuation(
      context.agent, options.requestId, options.decision,
    );
    context.fill?.take(undefined, options.stop);
    if (resumeUploadContinuation) context.fill?.goOn(options.stop);
    const resumeStrategyChoice = pendingResumeStrategyChoice(
      context.agent, options.requestId, options.decision,
    );
    if (options.decision.type === "custom") {
      const timestamp = context.currentUserMessage.timestamp = Date.now();
      context.currentUserMessage.text = options.decision.text;
      if (approval && options.decision.text.trim()) {
        context.sentMessage = textMessage(options.decision.text, timestamp);
        await saveBeforeRun(
          options.conversationId, context, [], options.conversations, options.persistence);
      }
    }
    await context.agent.resolveApproval(
      options.requestId, options.decision, context.sentMessage?.timestamp);
    await continueAfterResumeAugmentation({
      ...(approval?.actionType ? { actionType: approval.actionType } : {}),
      decision: options.decision,
      cancelled: isCancelRequested(),
      ...(context.workspaceStore.latest()?.candidateId
        ? { candidateId: context.workspaceStore.latest()!.candidateId } : {}),
      agent: context.agent,
      syncWorkspace: () => options.events.syncLatestWorkspace(options.conversationId, context),
    });
    // A task is woken by the card itself (bindApprovalTaskWake): prompting the chat too would do the work twice.
    const forTask = approval?.taskId !== undefined;
    const savedJobs = jdContinuation?.getSavedJobs() ?? [];
    if (savedJobs.length) await options.events.emitJdSaved(options.conversationId, options.requestId, savedJobs);
    if (savedJobs.length && !isCancelRequested()) {
      if (jdContinuation?.resumeRequested && savedJobs.length === 1) {
        announceResumeGenerationStart(context.agent, options.events, options.conversationId);
      }
      if (!forTask) await runContinuationPrompt(() => context.agent.prompt(buildJdContinuationPrompt(
        savedJobs, context.jdProposalStore.undecided().map(({ title }) => title))));
    }
    const grantedReason = writeAccessContinuation?.getGrantedReason();
    if (grantedReason && !forTask && !isCancelRequested()) {
      await context.advanceTaskStage?.("approved_action", "user_approved_browser_access");
      await runContinuationPrompt(() => context.agent.prompt(
        buildBrowserWriteAccessContinuationPrompt(grantedReason),
      ));
    }
    const uploadPrompt = resumeUploadContinuation?.getPrompt();
    if (uploadPrompt && !forTask && !isCancelRequested()) {
      await runContinuationPrompt(() => context.agent.prompt(uploadPrompt));
    }
    await continueAfterResumeStrategyChoice({
      choice: resumeStrategyChoice,
      cancelled: isCancelRequested(),
      agent: context.agent,
      events: options.events,
      conversationId: options.conversationId,
      useGeneralResume: () => activateBestAvailableGeneralResume({
        conversationId: options.conversationId,
        drafts: options.resumeDrafts,
        conversations: options.conversations,
        context,
        events: options.events,
      }),
    });
    return await saveTranscript(isCancelRequested());
  } catch (error) {
    keepSentMessage(context);
    // A model run (custom answer, continuation) refused because Stop fired.
    if (isEndedByStop(error, options.stop)) return await saveTranscript(true);
    failed = true;
    await showUndecidedJobs(context).catch(() => undefined);
    await options.persistence.enqueue(() => options.conversations.saveRunTerminal(
      options.conversationId,
      createRunTerminalForContext(context, isCancelRequested(), error),
    )).catch(() => undefined);
    throw error;
  } finally {
    unsubscribePersist();
    unbindCompaction();
    unbindStop();
    context.fill?.ended(options.stop.aborted, undefined, failed || !context.agent.getPendingApprovals().length);
    if (failed) await options.persistence.snapshot(options.conversationId, context).catch(() => {});
    delete context.sentMessage;
    options.runGate.finish(options.conversationId);
  }
}
