import type { AgentMessage } from "@earendil-works/pi-agent-core";
import type { Api, Model, Models } from "@earendil-works/pi-ai";
import type { CooltoAgent } from "../../agent/coolto-agent.js";
import { CONTEXT_SAFETY_TOKENS, summarizeWithinWindow } from "./context-compaction-summary.js";
import {
  compactionContextTokens,
  compactionTokens,
  historyTokens,
  retainAuthoritativeTail,
  textTokens,
} from "./context-compaction-tail.js";

const SUMMARY_TOKENS = 16_000;
const INPUT_HEADROOM_RATIO = 0.9;
const RECENT_TAIL_RATIO = 0.75;
const MIN_INPUT_BUDGET = 16_000;
const MIN_ANSWER_TOKENS = 4_096;
const PROFILE_PREFERENCE_TOOLS = new Set([
  "get_user_profile", "prepare_profile_update", "get_preferences",
  "resolve_preferences", "prepare_preference_change", "get_preference_suggestions",
]);
export const PROFILE_PREFERENCE_COMPACTION_MARKER = "Profile/Preference context expired; read the current local projection again.";

export interface ProfilePreferenceCompactionAuthority {
  profileVersion: number;
  resolutionHash: string;
}

export interface CompactionDependencies {
  models?: Models;
  model?: Model<Api>;
  thresholdTokens?: number;
  profilePreferenceAuthority?: ProfilePreferenceCompactionAuthority;
  /** The message about to be sent; it needs room next to the kept history. */
  incoming?: AgentMessage;
  /** The request being worked on; it stays word for word however long ago it was sent. */
  currentRequest?: number | undefined;
  /** Called before a summary is requested, whether or not it succeeds. */
  onSummary?: () => void;
  /** Aborts the summary request; defaults to the agent's current run (Stop) signal. */
  signal?: AbortSignal;
}

export interface ContextCompactionBudget {
  thresholdTokens: number;
  /** Bound for the whole request: instructions, tools, history and new message. */
  requestTokens: number;
  keepRecentTokens: number;
  summaryTokens: number;
}

/** `fixedTokens` is what every request carries besides the history. */
export function contextCompactionBudget(
  model: Model<Api>,
  serverPromptLimit?: number,
  fixedTokens = 0,
): ContextCompactionBudget {
  const requestTokens = Math.floor(modelInputCapacity(model, fixedTokens) * INPUT_HEADROOM_RATIO);
  const thresholdTokens = serverPromptLimit && serverPromptLimit > 0
    ? Math.min(requestTokens, Math.max(MIN_INPUT_BUDGET, Math.floor(serverPromptLimit * INPUT_HEADROOM_RATIO)))
    : requestTokens;
  const room = Math.max(0, Math.min(thresholdTokens, requestTokens - fixedTokens));
  return {
    thresholdTokens, requestTokens,
    keepRecentTokens: Math.floor(room * RECENT_TAIL_RATIO),
    summaryTokens: Math.min(SUMMARY_TOKENS, Math.floor(thresholdTokens * 0.1)),
  };
}

/**
 * Many models report maxTokens equal to the window, so at most half of it is
 * set aside for the answer. pi shortens the answer to the space that is left,
 * so instructions that need more than the other half may still use it.
 */
function modelInputCapacity(model: Model<Api>, fixedTokens: number): number {
  const window = model.contextWindow > 0 ? model.contextWindow : 2 * MIN_INPUT_BUDGET;
  const answer = Math.min(model.maxTokens > 0 ? model.maxTokens : window, Math.floor(window / 2));
  const largest = window - CONTEXT_SAFETY_TOKENS - MIN_ANSWER_TOKENS;
  return Math.max(window - answer, Math.min(largest, fixedTokens + MIN_INPUT_BUDGET));
}

export async function maybeCompactAgentContext(
  agent: CooltoAgent,
  deps: CompactionDependencies,
): Promise<boolean> {
  const compacted = await compactedMessages(agent, agent.getMessages(), deps);
  if (compacted) agent.replaceMessages(compacted);
  return Boolean(compacted);
}

/** A summary and the recent messages when `messages` need it; undefined when they do not. */
export async function compactedMessages(
  agent: Pick<CooltoAgent, "instructionText" | "runSignal">,
  messages: AgentMessage[],
  deps: CompactionDependencies,
): Promise<AgentMessage[] | undefined> {
  if (!deps.models || !deps.model) return undefined;
  const instructions = textTokens(agent.instructionText);
  const incoming = deps.incoming ? compactionTokens(deps.incoming) : 0;
  const budget = contextCompactionBudget(deps.model, deps.thresholdTokens, instructions + incoming);
  const context = compactionContextTokens(messages);
  const tokensBefore = context.tokens + incoming;
  const requestTokens = tokensBefore + (context.includesInstructions ? 0 : instructions);
  if (tokensBefore < budget.thresholdTokens && requestTokens < budget.requestTokens) return undefined;
  // Summarising a history hardly longer than its summary frees nothing.
  if (historyTokens(messages) <= 2 * budget.summaryTokens) return undefined;
  const signal = deps.signal ?? agent.runSignal;
  const safeMessages = redactProfilePreferenceMessages(messages, deps.profilePreferenceAuthority);
  deps.onSummary?.();
  const summary = await summarizeWithinWindow(
    safeMessages, deps.models, deps.model, budget.summaryTokens, signal);
  if (!summary || signal?.aborted) return undefined;
  const kept = new Set(retainAuthoritativeTail(safeMessages, budget.keepRecentTokens));
  return [{
    role: "compactionSummary", summary,
    tokensBefore, timestamp: Date.now(),
  }, ...safeMessages.filter((message) => kept.has(message) ||
    (message.role === "user" && message.timestamp === deps.currentRequest))];
}

export function redactProfilePreferenceMessages(
  messages: readonly AgentMessage[],
  authority?: ProfilePreferenceCompactionAuthority,
): AgentMessage[] {
  const marker = profilePreferenceCompactionMarker(authority);
  return messages.map((message) => {
    if (message.role === "toolResult" && PROFILE_PREFERENCE_TOOLS.has(message.toolName)) {
      const { details: _details, ...safe } = structuredClone(message);
      return {
        ...safe,
        content: [{ type: "text", text: JSON.stringify({
          transient: true, toolName: message.toolName, instruction: marker,
        }) }],
      } as AgentMessage;
    }
    if (message.role !== "assistant") return structuredClone(message);
    return {
      ...structuredClone(message),
      content: message.content.map((part) => part.type === "toolCall" && PROFILE_PREFERENCE_TOOLS.has(part.name)
        ? { ...part, arguments: { transient: true, toolName: part.name, instruction: marker } }
        : structuredClone(part)),
    } as AgentMessage;
  });
}

export function profilePreferenceCompactionMarker(
  authority?: ProfilePreferenceCompactionAuthority,
): string {
  const profileVersion = authority?.profileVersion ?? "unknown";
  const resolutionHash = authority?.resolutionHash ?? "unknown";
  return `${PROFILE_PREFERENCE_COMPACTION_MARKER} profileVersion=${profileVersion} resolutionHash=${resolutionHash}`;
}
