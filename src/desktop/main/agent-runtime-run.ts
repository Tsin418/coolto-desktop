import { isEndedByStop } from "../../agent/agent-run-signal.js";
import { readConfig } from "../../config.js";
import type { ResumeGenerationTraceStore } from "../../resume/performance/generation-trace-store.js";
import type { AgentPromptInput, ConversationDetail, MessageAttachment } from "../shared/types.js";
import type { AttachmentKinds } from "./attachment-notice.js";
import { createPromptMessage, keepSentMessage, takeFailedMessage, transcriptWithSentMessage } from "./agent-prompt-message.js";
import { compactBeforeAgentPrompt, compactDuringAgentRun } from "./agent-runtime-compaction.js";
import type { ConversationAgentContext } from "./agent-runtime-context.js";
import { executeAgentPrompt } from "./agent-runtime-prompt.js";
import { createRunTerminalForContext, withEmptyReply } from "./agent-runtime-terminal.js";
import type { ConversationRunGate } from "./conversation-run-gate.js";
import type { ConversationStore } from "./conversation-store.js";
import type { ResumeDraftService } from "./resume-drafts/resume-draft-service.js";
import { turnNotices } from "./turn-notices.js";

/** Serialized transcript writes of the runtime; one failed write does not block the next. */
export interface AgentRunPersistence {
  enqueue<T>(task: () => Promise<T>): Promise<T>;
  /** Transcript only; run outcome and attachments are saved by the run itself. */
  snapshot(conversationId: string, context: ConversationAgentContext): Promise<void>;
}

/** Saves the transcript after every finished turn, so a crash costs at most one turn. */
export function persistEveryTurn(
  conversationId: string,
  context: ConversationAgentContext,
  persistence: AgentRunPersistence,
): () => void {
  return context.agent.subscribe((event) => {
    if (event.type === "turn.completed") {
      void persistence.snapshot(conversationId, context).catch(() => {});
    }
  });
}

/** The last save of a run. Noted at once, as a quit may already wait right behind it. */
export function saveOutcome(
  context: ConversationAgentContext, persistence: AgentRunPersistence, save: () => Promise<ConversationDetail>,
): Promise<ConversationDetail> {
  return persistence.enqueue(async () => {
    const detail = await save();
    context.outcomeSaved = true;
    return detail;
  });
}

/**
 * Saves the sent message before anything slow or fallible starts. False when the
 * disk refused: the run still answers, and its final save tries again.
 */
export async function saveBeforeRun(
  conversationId: string,
  context: ConversationAgentContext,
  attachments: MessageAttachment[],
  conversations: ConversationStore,
  persistence: AgentRunPersistence,
): Promise<boolean> {
  const { sentMessage } = context;
  if (!sentMessage) return true;
  return persistence.enqueue(() => conversations.saveSentMessage(
    conversationId, transcriptWithSentMessage(context), { timestamp: sentMessage.timestamp, attachments },
  )).then(() => true, () => false);
}

/** One user message: saved first, then prepared, run and saved with its outcome. */
export async function runAgentPrompt(options: {
  input: AgentPromptInput;
  context: ConversationAgentContext;
  attachments: MessageAttachment[];
  /** What the attached files are, read just before the message is made. */
  attachmentKinds?: () => Promise<AttachmentKinds>;
  stop: AbortSignal;
  runGate: ConversationRunGate;
  traces: ResumeGenerationTraceStore;
  resumeDrafts: ResumeDraftService;
  conversations: ConversationStore;
  persistence: AgentRunPersistence;
  /** The message waits while another conversation answers, instead of being refused. */
  onWaiting?: (() => void) | undefined;
}): Promise<ConversationDetail> {
  const { input, context, attachments, stop, traces, conversations, persistence } = options;
  const { conversationId } = input;
  const waits = options.onWaiting !== undefined && options.runGate.isBusyElsewhere(conversationId);
  if (!waits) options.runGate.begin(conversationId);
  delete context.outcomeSaved;
  // Compaction's summary and agent.prompt() (right before the model) honor it.
  const unbindStop = context.agent.bindRunSignal(stop);
  traces.start(conversationId, readConfig().modelId);
  let failed = false;
  let unsaved: { attachments: MessageAttachment[]; timestamp: number } | undefined;
  let unsubscribePersist = () => {};
  let unbindCompaction = () => {};
  try {
    const sent = context.sentMessage = (input.retry && takeFailedMessage(context, input.text))
      || createPromptMessage(input, attachments, undefined, await turnNotices(context, conversationId, conversations),
        attachments.length ? await options.attachmentKinds?.() : undefined);
    const saved = await saveBeforeRun(conversationId, context, attachments, conversations, persistence);
    if (!saved) unsaved = { attachments, timestamp: sent.timestamp };
    if (waits) {
      options.onWaiting?.();
      await options.runGate.beginInTurn(conversationId, stop);
    }
    stop.throwIfAborted();
    await context.refreshProfilePreferenceContext?.();
    stop.throwIfAborted();
    await compactBeforeAgentPrompt(context);
    stop.throwIfAborted();
    context.fill?.take(input.fillTicket, stop);
    unsubscribePersist = persistEveryTurn(conversationId, context, persistence);
    unbindCompaction = compactDuringAgentRun(context);
    const { messages } = await executeAgentPrompt({
      prompt: input, context, resumeDrafts: options.resumeDrafts, pendingAttachments: attachments,
    });
    const lastAssistant = messages.findLast((message) => message.role === "assistant");
    const completed = lastAssistant
      ? { timestamp: lastAssistant.timestamp, completedAt: new Date().toISOString() } : undefined;
    return await saveOutcome(context, persistence, () => conversations.saveMessages(
      conversationId, messages, unsaved?.attachments, unsaved?.timestamp, completed,
      withEmptyReply(createRunTerminalForContext(context, stop.aborted), messages),
    ));
  } catch (error) {
    keepSentMessage(context);
    if (isEndedByStop(error, stop)) {
      // A Stop is not a failure: what is there is saved and shown as stopped.
      traces.recordStopReason(conversationId, "cancelled");
      return await saveOutcome(context, persistence, () => conversations.saveMessages(
        conversationId, context.agent.getMessages(), unsaved?.attachments, unsaved?.timestamp, undefined,
        createRunTerminalForContext(context, true),
      ));
    }
    failed = true;
    await persistence.enqueue(() => conversations.saveRunTerminal(
      conversationId, createRunTerminalForContext(context, stop.aborted, error),
    )).catch(() => undefined);
    throw error;
  } finally {
    unsubscribePersist();
    unbindCompaction();
    unbindStop();
    context.fill?.ended(stop.aborted, input.fillTicket, failed || !context.agent.getPendingApprovals().length);
    if (failed) await persistence.snapshot(conversationId, context).catch(() => {});
    traces.finish(conversationId, {
      workspaceStatus: context.workspaceStore.latest()?.status ?? null,
      failed,
    });
    delete context.sentMessage;
    delete context.activeEdit;
    options.runGate.finish(conversationId);
  }
}
