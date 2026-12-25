import { Agent, convertToLlm, type AgentMessage, type AgentTool } from
  "@earendil-works/pi-agent-core";
import { ApprovalManager } from "../approvals/approval-manager.js";
import type { ApprovalDecision, ApprovalRequest } from "../approvals/types.js";
import { modelCallError, OUTPUT_REPETITION_ERROR,
  outputRepetitionError, turnGovernorError } from "./agent-errors.js";
import { AgentRunSignal } from "./agent-run-signal.js";
import type { CooltoAgentListener, CooltoAgentOptions, RequestInstructions } from "./coolto-agent-types.js";
import { subscribeCooltoAgent } from "./coolto-agent-subscription.js";
import { askAgain, isLongAnswer, keepAsCutOff, recoverFromOutputRepetition, recoverFromTurnGovernor,
  recoveryRequiresToolCall, recoveryStreamOptions, stoppedNotFailed } from "./model-output-recovery.js";
import { wrapResumeGenerationFollowUp } from "./internal-prompt.js";
import { isWorthAnotherTry } from "./provider-error-message.js";
import { StreamingOutputRepetitionGuard, type OutputRepetitionReason } from "./output-repetition-guard.js";
import { RunCompaction } from "./run-compaction.js";
import type { TurnGovernor } from "./turn-governor.js";
export class CooltoAgent {
  readonly #agent: Agent;
  readonly #approvalManager: ApprovalManager | undefined;
  readonly #outputRepetitionGuard = new StreamingOutputRepetitionGuard();
  readonly #turnGovernor: TurnGovernor | undefined;
  readonly #outputRepetitionRecovery: CooltoAgentOptions["outputRepetitionRecovery"];
  readonly #turnGovernorRecovery: CooltoAgentOptions["turnGovernorRecovery"];
  /** What the next model call carries besides the messages. */
  readonly #carried: () => RequestInstructions;
  #modelCallCount = 0;
  #stoppedForOutputRepetition = false;
  #outputRepetitionReason: OutputRepetitionReason | undefined;
  #requireToolCall = false;
  #modelErrorMessage: string | undefined;
  #transientRecoveryRemaining = 0;
  #promptSequence = 0;
  readonly #run = new AgentRunSignal();
  public readonly compaction = new RunCompaction();
  public constructor(options: CooltoAgentOptions) {
    this.#approvalManager = options.approvalManager;
    this.#turnGovernor = options.turnGovernor;
    this.#outputRepetitionRecovery = options.outputRepetitionRecovery;
    this.#turnGovernorRecovery = options.turnGovernorRecovery;
    this.#carried = () => {
      const { systemPrompt, tools, messages } = this.#agent.state;
      return options.describeRequest?.(tools, messages) ?? { systemPrompt, tools };
    };
    this.#agent = new Agent({
      initialState: {
        systemPrompt: options.systemPrompt,
        model: options.model,
        tools: options.tools,
        thinkingLevel: options.thinkingLevel ?? "off",
      },
      // pi's harness conversion keeps compactionSummary as model context; the
      // bare Agent default would silently drop it.
      convertToLlm,
      streamFn: (model, context, streamOptions) => options.streamFn(
        model, { ...context, ...this.#carried() },
        recoveryStreamOptions(streamOptions, this.#requireToolCall),
      ),
      // Read-only tools may run together. Tools that mutate a workspace or
      // prepare an approval opt back into sequential execution themselves.
      toolExecution: "parallel",
      ...(options.getApiKey ? { getApiKey: options.getApiKey } : {}),
      ...(options.beforeToolCall ? { beforeToolCall: options.beforeToolCall } : {}),
      ...(options.afterToolCall ? { afterToolCall: options.afterToolCall } : {}),
      prepareNextTurnWithContext: (turn, signal) => this.compaction.nextTurn(this.#agent, turn, signal),
      ...(options.transformContext ? { transformContext: options.transformContext } : {}),
      ...(options.shouldStopAfterTurn
        ? { shouldStopAfterTurn: options.shouldStopAfterTurn } : {}),
    });
    this.#agent.subscribe((event, signal) => {
      if (event.type === "message_start" && event.message.role === "assistant") {
        this.#modelCallCount += 1;
        this.#outputRepetitionGuard.reset();
        this.#outputRepetitionReason = undefined;
      }
      if (
        event.type === "message_update" && !this.#outputRepetitionReason &&
        event.assistantMessageEvent.type === "text_delta" &&
        (this.#outputRepetitionReason = this.#outputRepetitionGuard.append(
          event.assistantMessageEvent.delta,
        ))
      ) {
        const reason = this.#outputRepetitionReason;
        this.#stoppedForOutputRepetition =
          !isLongAnswer(reason, () => this.#outputRepetitionRecovery?.(this.#promptSequence, reason));
        this.#agent.abort();
      }
      if (event.type === "message_end" && event.message.role === "assistant") {
        stoppedNotFailed(event.message, signal);
        this.#modelErrorMessage = event.message.stopReason === "error"
          ? event.message.errorMessage ?? "模型调用失败"
          : undefined;
      }
      if (event.type === "tool_execution_start") {
        this.#requireToolCall = false;
      }
      if (
        event.type === "turn_end" &&
        event.message.role === "assistant" && event.toolResults.length === 0 &&
        event.message.stopReason !== "error" &&
        event.message.stopReason !== "aborted"
      ) {
        const followUp = options.automaticFollowUp?.(this.#promptSequence, event.message);
        if (followUp) {
          const instruction = typeof followUp === "string" ? followUp : followUp.instruction;
          this.#requireToolCall = typeof followUp === "string" ? true : followUp.requireToolCall;
          this.#agent.followUp({ role: "user",
            content: wrapResumeGenerationFollowUp(instruction), timestamp: Date.now() });
        }
      }
    });
  }
  public get isRunning(): boolean { return this.#agent.state.isStreaming; }
  /** Total assistant model calls across all prompts since construction. */
  public get modelCallCount(): number { return this.#modelCallCount; }
  public get stoppedForOutputRepetition(): boolean { return this.#stoppedForOutputRepetition; }
  public get outputRepetitionReason(): OutputRepetitionReason | undefined { return this.#outputRepetitionReason; }
  public get runGuardStopReason() {
    return this.#stoppedForOutputRepetition
      ? this.#outputRepetitionReason : this.#turnGovernor?.stopReason;
  }
  public get runStopError(): string | undefined {
    const guardError = this.#guardStopError;
    if (guardError) return guardError;
    if (!this.#modelErrorMessage) return undefined;
    return modelCallError(this.#modelErrorMessage);
  }
  public get toolNames(): string[] {
    return this.#agent.state.tools.map((tool) => tool.name);
  }
  /** For context-size estimates. */
  public get instructionText(): string {
    const { systemPrompt, tools } = this.#carried();
    return systemPrompt + JSON.stringify(tools.map(({ name, description, parameters }) => ({ name, description, parameters })));
  }
  public setTools(tools: AgentTool[]): void {
    if (this.isRunning) throw new Error("Agent 运行期间不能切换工具");
    this.#agent.state.tools = tools;
  }
  /** Binds the host's per-run Stop signal; returns the unbind function. */
  public bindRunSignal(signal: AbortSignal): () => void {
    return this.#run.bind(signal, () => this.#agent.abort());
  }
  public get runSignal(): AbortSignal | undefined { return this.#run.signal; }
  /** `timestamp` identifies the user message; `beside` stays on it, where no model reads. */
  public async prompt(input: string, timestamp = Date.now(), beside: object = {}): Promise<void> {
    const text = input.trim();
    if (text.length === 0) return;
    this.#run.throwIfAborted();
    // A host follow-up queued by a turn that also stopped the run is stale
    // (an active, still-settling run keeps its queue: pi rejects this prompt).
    if (!this.isRunning) this.#agent.clearFollowUpQueue();
    this.#stoppedForOutputRepetition = false;
    this.#outputRepetitionReason = undefined;
    this.#promptSequence += 1;
    this.#modelErrorMessage = undefined;
    this.#transientRecoveryRemaining = 1;
    this.#turnGovernor?.reset();
    this.#outputRepetitionGuard.reset();
    try {
      await this.#agent.prompt({ role: "user", content: [{ type: "text", text }], timestamp, ...beside });
      this.#requireToolCall = false;
      if (!this.#run.aborted) await this.#recoverAfterPrompt();
    } finally {
      if (!this.isRunning) this.#agent.clearFollowUpQueue();
    }
  }
  async #recoverAfterPrompt(): Promise<void> {
    while (
      this.#stoppedForOutputRepetition &&
      this.#discardAbortedAssistantMessage()
    ) {
      const recoveryAuthority = this.#outputRepetitionReason
        ? this.#outputRepetitionRecovery?.(
            this.#promptSequence, this.#outputRepetitionReason)
        : undefined;
      this.#stoppedForOutputRepetition = false;
      this.#outputRepetitionGuard.reset();
      this.#requireToolCall = recoveryRequiresToolCall(recoveryAuthority);
      try {
        await recoverFromOutputRepetition(this.#agent, recoveryAuthority);
      } finally {
        this.#requireToolCall = false;
      }
    }
    if (this.#outputRepetitionReason && !this.#stoppedForOutputRepetition) keepAsCutOff(this.#agent);
    if (
      isWorthAnotherTry(this.#modelErrorMessage) &&
      this.#transientRecoveryRemaining > 0 &&
      this.#agent.state.messages.at(-1)?.role === "assistant"
    ) {
      this.#transientRecoveryRemaining -= 1;
      this.#modelErrorMessage = undefined;
      await askAgain(this.#agent);
    }
    await recoverFromTurnGovernor(this.#agent, this.#turnGovernor,
      this.#turnGovernorRecovery, this.#promptSequence);
  }
  public getMessages(): AgentMessage[] { return structuredClone(this.#agent.state.messages); }
  /** The answer that is being written at this moment. */
  public get replySoFar(): AgentMessage | undefined { return this.#agent.state.streamingMessage; }
  public replaceMessages(messages: AgentMessage[]): void {
    if (this.isRunning) throw new Error("Agent 运行期间不能切换对话");
    this.#agent.state.messages = structuredClone(messages);
  }
  public getPendingApprovals(): ApprovalRequest[] {
    return this.#approvalManager?.listPending() ?? [];
  }
  public async resolveApproval(
    requestId: string,
    decision: ApprovalDecision,
    answerTimestamp?: number,
  ): Promise<void> {
    if (!this.#approvalManager) {
      throw new Error("当前 Agent 未配置审批管理器");
    }
    await this.#approvalManager.resolve(requestId, decision);
    if (decision.type === "custom") {
      await this.prompt(decision.text, answerTimestamp);
    }
  }
  public cancel(): void { this.#agent.abort(); }
  public reset(): void { this.#agent.reset(); }
  public subscribe(listener: CooltoAgentListener): () => void {
    return subscribeCooltoAgent(this.#agent, this.#approvalManager, {
      transientRecoveryPending: () =>
        isWorthAnotherTry(this.#modelErrorMessage) && this.#transientRecoveryRemaining > 0,
      guardStopError: () => this.#guardStopError,
      stoppedForOutputRepetition: () => this.#stoppedForOutputRepetition,
      turnGovernorStopReason: () => this.#turnGovernor?.stopReason,
    }, listener);
  }

  #discardAbortedAssistantMessage(): boolean {
    const messages = this.#agent.state.messages;
    const last = messages.at(-1);
    if (last?.role !== "assistant") return false;
    this.#agent.state.messages = messages.slice(0, -1);
    return true;
  }
  get #guardStopError(): string | undefined {
    if (this.#stoppedForOutputRepetition) {
      return outputRepetitionError(this.#outputRepetitionReason);
    }
    const reason = this.#turnGovernor?.stopReason;
    return reason ? turnGovernorError(reason) : undefined;
  }
}

export { OUTPUT_REPETITION_ERROR, TURN_GOVERNOR_ERROR } from "./agent-errors.js";
export type { CooltoAgentOptions, CooltoAgentListener } from "./coolto-agent-types.js";
