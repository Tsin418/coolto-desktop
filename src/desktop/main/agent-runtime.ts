import type { WebContents } from "electron";
import type { CurrentUserReader, ExperienceReader, ExperienceWriter, JdReader, JdWriter, UserProfileReader } from "../../api/types.js";
import type { ApprovalDecision } from "../../approvals/types.js";
import type { BrowserAgentController } from "../../browser/agent-control-types.js";
import type { BrowserPageOperator } from "../../browser/types.js";
import type { AgentHarnessServices } from "../../agent-task/agent-harness-services.js";
import type { AgentTaskProposalService } from "./agent-task/agent-task-proposal-service.js";
import type { ApplicationProposalService } from "./application-library/application-proposal-service.js";
import type { ApplicationSyncStore } from "./application-library/application-sync-store.js";
import type { MailConnectionRegistry } from "../../inbox-signals/inbox-signal-types.js";
import type { InterviewSyncStore } from "./tracker/interview-sync-store.js";
import type { InterviewProposalService } from "./tracker/interview-proposal-service.js";
import type { ResumePdfCompiler } from "../../resume/export/types.js";
import type { ResumePublicationGateway } from "../../resume/save/types.js";
import type { AgentPromptInput, ConversationDetail } from "../shared/types.js";
import { AgentContextFactory } from "./agent-context-factory.js";
import { AgentRuntimeContextStore } from "./agent-runtime-context-loader.js";
import { resolveAgentApproval } from "./agent-runtime-approval.js";
import { AgentRuntimeEvents } from "./agent-runtime-events.js";
import { runAgentPrompt, type AgentRunPersistence } from "./agent-runtime-run.js";
import { promptSignals } from "./agent-turn-signals.js";
import { transcriptSoFar, transcriptWithSentMessage } from "./agent-prompt-message.js";
import { createInterruptedTerminal } from "./agent-runtime-terminal.js";
import type { ConversationAgentContext } from "./agent-runtime-context.js";
import { ConversationSelectedFiles } from "./conversation-selected-files.js";
import { ConversationStore } from "./conversation-store.js";
import { ResumeDraftService } from "./resume-drafts/resume-draft-service.js";
import { ResumeGenerationTraceStore } from "../../resume/performance/generation-trace-store.js";
import type { ProfileProposalExecutor } from "../../profile/types.js";
import type { ExperienceProposalService } from "./experience-library/experience-proposal-service.js";
import { ConversationRunGate } from "./conversation-run-gate.js";
import { AgentRunCancellation } from "./agent-run-cancellation.js";
import { LocalExperienceMaterialCommitter } from "./experience-library/experience-material-committer.js";
import type { ManagedResumeUploadService } from "./agent-task/managed-resume-upload-service.js";
import type { PreferenceProposalService } from "./preference/preference-proposal-service.js";
import type { PreferenceSuggestionStore } from "./agent-task/preference-suggestion-store.js";
import type { PreferenceReaderV1 } from "../../preference/types.js";
import type { MaterialHostPort } from "../../material/material-host-contract.js";
export class DesktopAgentRuntime {
  readonly #store: ConversationStore; readonly #resumeDrafts: ResumeDraftService;
  readonly #events: AgentRuntimeEvents;
  readonly #traces = new ResumeGenerationTraceStore();
  readonly #contexts: AgentRuntimeContextStore;
  readonly #runGate = new ConversationRunGate();
  readonly #runs = new AgentRunCancellation();
  #persistChain: Promise<void> = Promise.resolve();
  readonly #persistence: AgentRunPersistence = {
    enqueue: (task) => this.#enqueuePersist(task),
    // A waiting snapshot saves the latest transcript when its turn comes, so a
    // slow disk never builds up a queue in front of the final save.
    snapshot: (conversationId, context) => {
      const waiting = this.#waitingSnapshots.get(context);
      if (waiting) return waiting;
      const snapshot = this.#enqueuePersist(async () => {
        this.#waitingSnapshots.delete(context);
        await this.#store.saveMessages(conversationId, transcriptWithSentMessage(context));
      });
      this.#waitingSnapshots.set(context, snapshot);
      return snapshot;
    },
  };
  readonly #waitingSnapshots = new Map<ConversationAgentContext, Promise<void>>();
  readonly #selectedFiles: ConversationSelectedFiles;
  public constructor(
    currentUser: CurrentUserReader, ownerId: string, store: ConversationStore,
    resumeDrafts: ResumeDraftService, target: WebContents,
    resumeCompiler: ResumePdfCompiler, selectedFiles: ConversationSelectedFiles,
    browserAgentController: BrowserAgentController,
    browserPageOperator: BrowserPageOperator, agentHarness: AgentHarnessServices,
    agentTaskProposals: AgentTaskProposalService, resumePublications: ResumePublicationGateway,
    applications: ApplicationSyncStore, applicationProposals: ApplicationProposalService,
    deliveryResumeFiles: import("../../delivery-resume-files/types.js").DeliveryResumeFileStore,
    managedResumeUploads: ManagedResumeUploadService, mailConnections: MailConnectionRegistry,
    interviews: InterviewSyncStore, interviewProposals: InterviewProposalService, reminderProposals: import("./tracker/reminder-proposal-service.js").ReminderProposalService,
    experiences: ExperienceReader & ExperienceWriter,
    jds: JdReader & JdWriter, profiles: UserProfileReader,
    profileProposals: ProfileProposalExecutor,
    preferences: PreferenceReaderV1,
    preferenceProposals: PreferenceProposalService,
    preferenceSuggestions: PreferenceSuggestionStore,
    experienceProposals: ExperienceProposalService,
    materialHost: MaterialHostPort,
    noteProposals?: import("./tracker/note-proposal-service.js").NoteProposalService,
  ) {
    // Keep the pre-Profile/PREF positional constructor usable for focused
    // runtime tests and embedders while the production path passes ownerId.
    // The production create-user-services call always takes the new branch.
    const legacyStore = store === undefined &&
      typeof ownerId === "object" && ownerId !== null
      ? ownerId as unknown as ConversationStore
      : undefined;
    const actualStore = (legacyStore ?? store) as ConversationStore;
    const actualResumeDrafts = (legacyStore
      ? store
      : resumeDrafts) as unknown as ResumeDraftService;
    const actualOwnerId = legacyStore ? "legacy-runtime" : ownerId;
    this.#store = actualStore;
    this.#resumeDrafts = actualResumeDrafts;
    this.#selectedFiles = selectedFiles;
    this.#events = new AgentRuntimeEvents(target, actualStore, actualResumeDrafts, this.#traces,
      new LocalExperienceMaterialCommitter(experiences, experienceProposals));
    const contextFactory = new AgentContextFactory({
      ownerId: actualOwnerId,
      currentUser,
      resumeCompiler,
      selectedFiles,
      browserAgentController, browserPageOperator, agentHarness,
      agentTaskProposals, applications, applicationProposals, mailConnections,
      deliveryResumeFiles, managedResumeUploads, interviews, interviewProposals, reminderProposals, noteProposals,
      resumePublications,
      experiences,
      jds,
      profiles,
      profileProposals,
      preferences,
      preferenceProposals,
      preferenceSuggestions,
      experienceProposals, materialHost, resumeDrafts: actualResumeDrafts, events: this.#events,
      traces: this.#traces,
    });
    this.#contexts = new AgentRuntimeContextStore({
      contextFactory,
      store: actualStore,
      resumeDrafts: actualResumeDrafts,
    });
  }
  public get isRunning(): boolean { return this.#runGate.isRunning; }
  public async pendingApprovals(conversationId: string) {
    return (await this.#contextFor(conversationId)).agent.getPendingApprovals();
  }
  /** One conversation answers at a time; refused while another one does (background tasks try again). */
  public async prompt(input: AgentPromptInput, onWaiting?: () => void): Promise<ConversationDetail> {
    // Stop token from IPC arrival: a Stop during setup applies to this run.
    const run = this.#runs.open(input.conversationId);
    try { return await this.#prompt(input, run.signal, onWaiting); } finally { this.#runs.close(run); }
  }
  /** What the user sends waits for its turn instead, and the chat says so. */
  public promptInTurn(input: AgentPromptInput): Promise<ConversationDetail> {
    if (this.isConversationBusy(input.conversationId)) return Promise.reject(new Error("正在处理上一条消息，请稍候再试"));
    return this.prompt(input, () => { this.#events.emitWaiting(input.conversationId); });
  }
  async #prompt(input: AgentPromptInput, stop: AbortSignal, onWaiting?: () => void): Promise<ConversationDetail> {
    const conversationId = input.conversationId;
    if (!this.#runGate.isAccepting) throw new Error("运行时正在退出，请稍候再试");
    const context = await this.#contextFor(conversationId);
    // Ordinary prompts always start from host-safe discovery.  A managed task
    // may narrow/expand within its capability grant in the context factory;
    // renderer input has no authority to choose a domain.
    const attachments = this.#selectedFiles.list(conversationId)
      .map((file) => ({ ...file, fileId: file.id, status: "pending" as const }));
    await context.scopeTools(input.text, promptSignals(input, attachments.length));
    if (context.agent.isRunning) throw new Error("正在处理上一条消息，请稍候再试");
    return runAgentPrompt({
      input, context, stop, onWaiting, attachments,
      attachmentKinds: () => this.#selectedFiles.kinds(conversationId),
      runGate: this.#runGate, traces: this.#traces, resumeDrafts: this.#resumeDrafts,
      conversations: this.#store, persistence: this.#persistence,
    });
  }
  /** The user's Stop: ends the waiting of the chat on screen, or else what runs. */
  public stop(): void {
    const waiting = this.#runGate.waitingConversationIds;
    if (waiting.length) this.#runs.cancel(waiting);
    else this.cancel();
  }
  /** A task is paused or ended: the user's message that waits behind it is not part of it. */
  public cancelTaskRun(): void { this.cancel(this.#runGate.waitingConversationIds); }
  public cancel(except: readonly string[] = []): void {
    this.#runs.cancelAll(except);
    const id = this.#runGate.currentConversationId;
    if (id) { this.#traces.recordStopReason(id, "cancelled"); this.#contexts.get(id)?.agent.cancel(); }
  }
  public async quiesce(): Promise<void> {
    this.#runGate.quiesce();
    this.cancel();
    // Runs still loading their context have not entered the run gate yet.
    await Promise.all([this.#runGate.waitForIdle(), this.#runs.waitForIdle()]);
    await this.flushPending();
  }
  /** Before the app quits: saves what is there of a running answer, marked as unfinished. */
  public async flushPending(): Promise<void> {
    const conversationId = this.#runGate.currentConversationId;
    if (!conversationId) return;
    const context = this.#contexts.get(conversationId);
    if (!context) return;
    await this.#enqueuePersist(() => this.#store.saveMessages(
      conversationId, transcriptSoFar(context), undefined, undefined, undefined,
      createInterruptedTerminal(context),
    ));
  }
  /** 串行化持久化任务，避免并发写同一会话文件；单任务失败不阻塞后续。 */
  #enqueuePersist<T>(task: () => Promise<T>): Promise<T> {
    const next = this.#persistChain.then(task);
    this.#persistChain = next.then(() => undefined, () => undefined);
    return next;
  }
  public generationTrace(conversationId: string) { return this.#traces.latestForConversation(conversationId); }
  public async resolveApproval(
    conversationId: string,
    requestId: string,
    decision: ApprovalDecision,
  ): Promise<ConversationDetail> {
    // Like prompt(): a Stop during context load or the queue applies to this resolution.
    const run = this.#runs.open(conversationId);
    try {
      return await resolveAgentApproval({
        conversationId, requestId, decision,
        getContext: (id) => this.#contextFor(id),
        runGate: this.#runGate, events: this.#events,
        resumeDrafts: this.#resumeDrafts, conversations: this.#store, stop: run.signal,
        persistence: this.#persistence,
      });
    } finally { this.#runs.close(run); }
  }
  /** True from the arrival of a prompt or approval until it settled, context loading included. */
  public isConversationBusy(conversationId: string): boolean {
    return this.#runs.isOpen(conversationId);
  }
  /** Whether a card of this conversation still waits for the user; a relaunch forgets it. */
  public hasPendingApproval(conversationId: string): boolean {
    return (this.#contexts.get(conversationId)?.agent.getPendingApprovals().length ?? 0) > 0;
  }
  /** Drops a deleted conversation's cached context; no-op (false) while it runs (the run owns it). */
  public releaseConversation(conversationId: string): boolean {
    if (this.#runGate.currentConversationId === conversationId) return false;
    this.#contexts.clear(conversationId);
    return true;
  }
  async #contextFor(conversationId: string) {
    return this.#contexts.load(conversationId);
  }
}
