import type { AgentMessage } from "@earendil-works/pi-agent-core";
import type { Api, Model, Models } from "@earendil-works/pi-ai";
import { generateSummary } from "@earendil-works/pi-agent-core";
import type { CooltoAgent } from "../../agent/coolto-agent.js";
import {
  compactionContextTokens,
  retainAuthoritativeTail,
} from "./context-compaction-tail.js";

const SUMMARY_TOKENS = 16_000;
const INPUT_HEADROOM_RATIO = 0.9;
const RECENT_TAIL_RATIO = 0.75;
const MIN_INPUT_BUDGET = 16_000;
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
  /** Aborts the summary request; defaults to the agent's current run (Stop) signal. */
  signal?: AbortSignal;
}

export interface ContextCompactionBudget {
  thresholdTokens: number;
  keepRecentTokens: number;
  summaryTokens: number;
}

export function contextCompactionBudget(
  model: Model<Api>,
  serverPromptLimit?: number,
): ContextCompactionBudget {
  const modelInputCapacity = Math.max(MIN_INPUT_BUDGET, model.contextWindow - model.maxTokens);
  const serverCapacity = serverPromptLimit && serverPromptLimit > 0 ? serverPromptLimit : modelInputCapacity;
  const inputCapacity = Math.min(modelInputCapacity, serverCapacity);
  const thresholdTokens = Math.max(MIN_INPUT_BUDGET, Math.floor(inputCapacity * INPUT_HEADROOM_RATIO));
  return {
    thresholdTokens, keepRecentTokens: Math.floor(thresholdTokens * RECENT_TAIL_RATIO),
    summaryTokens: Math.min(SUMMARY_TOKENS, Math.floor(thresholdTokens * 0.1)),
  };
}

export async function maybeCompactAgentContext(
  agent: CooltoAgent,
  deps: CompactionDependencies,
): Promise<boolean> {
  if (!deps.models || !deps.model) return false;
  const budget = contextCompactionBudget(deps.model, deps.thresholdTokens);
  const messages = agent.getMessages();
  const tokensBefore = compactionContextTokens(messages);
  if (tokensBefore < budget.thresholdTokens) return false;
  const signal = deps.signal ?? agent.runSignal;
  const safeMessages = redactProfilePreferenceMessages(messages, deps.profilePreferenceAuthority);
  const summary = await generateSummary(safeMessages, deps.models, deps.model, budget.summaryTokens, signal);
  if (summary.ok === false || !summary.value || signal?.aborted) return false;
  const kept = retainAuthoritativeTail(safeMessages, budget.keepRecentTokens);
  agent.replaceMessages([{
    role: "compactionSummary", summary: summary.value,
    tokensBefore, timestamp: Date.now(),
  }, ...kept]);
  return true;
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
