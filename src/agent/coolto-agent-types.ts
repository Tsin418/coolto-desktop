import type {
  AgentMessage,
  AgentTool,
  AfterToolCallContext,
  AfterToolCallResult,
  BeforeToolCallContext,
  BeforeToolCallResult,
  ShouldStopAfterTurnContext,
  StreamFn,
  ThinkingLevel,
} from "@earendil-works/pi-agent-core";
import type { Api, Model } from "@earendil-works/pi-ai";

import type { ApprovalManager } from "../approvals/approval-manager.js";
import type { CooltoAgentEvent } from "./events.js";
import type { TurnGovernor, TurnGovernorStopReason } from "./turn-governor.js";
import type { OutputRepetitionReason } from "./output-repetition-guard.js";

export interface CooltoAgentOptions {
  model: Model<Api>;
  streamFn: StreamFn;
  systemPrompt: string;
  tools: AgentTool[];
  thinkingLevel?: ThinkingLevel;
  getApiKey?: (provider: string) => string | undefined;
  beforeToolCall?: (
    context: BeforeToolCallContext,
    signal?: AbortSignal,
  ) => Promise<BeforeToolCallResult | undefined>;
  afterToolCall?: (
    context: AfterToolCallContext,
    signal?: AbortSignal,
  ) => Promise<AfterToolCallResult | undefined>;
  transformContext?: (
    messages: AgentMessage[],
    signal?: AbortSignal,
  ) => Promise<AgentMessage[]>;
  shouldStopAfterTurn?: (
    context: ShouldStopAfterTurnContext,
    signal?: AbortSignal,
  ) => boolean | Promise<boolean>;
  automaticFollowUp?: (
    promptSequence: number,
    message: AgentMessage,
  ) => string | AutomaticFollowUpInstruction | undefined;
  outputRepetitionRecovery?: (
    promptSequence: number,
    reason: OutputRepetitionReason,
  ) => string | undefined;
  turnGovernorRecovery?: (
    promptSequence: number,
    reason: TurnGovernorStopReason,
  ) => string | undefined;
  turnGovernor?: TurnGovernor;
  describeRequest?: DescribeRequest;
  approvalManager?: ApprovalManager;
}

/** What a request carries besides the messages. */
export interface RequestInstructions {
  systemPrompt: string;
  tools: AgentTool[];
}

/**
 * Picks the rules and tools of the next model call from what the chat may use. A tool that is
 * left out can still be run: the model may know it from earlier in the conversation.
 */
export type DescribeRequest = (
  tools: AgentTool[],
  messages: readonly AgentMessage[],
) => RequestInstructions;

export interface AutomaticFollowUpInstruction {
  instruction: string;
  requireToolCall: boolean;
}

export type CooltoAgentListener = (
  event: CooltoAgentEvent,
  signal: AbortSignal,
) => void | Promise<void>;
