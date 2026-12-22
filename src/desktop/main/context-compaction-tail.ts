import {
  estimateContextTokens,
  estimateTokens,
  type AgentMessage,
} from "@earendil-works/pi-agent-core";

// pi's estimateTokens counts every character as a quarter token. CJK text is
// closer to one token per character (DeepSeek documents ~0.6), so count each
// wide character as one token: the tail stays inside the provider-measured
// budget instead of keeping a whole Chinese conversation.
const WIDE_CHARACTER =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}　-〿＀-￯]/gu;

export function textTokens(text: string): number {
  return Math.ceil(text.length / 4 + (text.match(WIDE_CHARACTER)?.length ?? 0) * 0.75);
}

/** Token estimate for one message: pi's chars/4 plus the CJK correction. */
export function compactionTokens(message: AgentMessage): number {
  const counted = "content" in message ? message.content
    : "summary" in message ? message.summary : "";
  const wide = JSON.stringify(counted ?? "").match(WIDE_CHARACTER)?.length ?? 0;
  return estimateTokens(message) + Math.ceil(wide * 0.75);
}

export function historyTokens(messages: AgentMessage[]): number {
  return messages.reduce((total, message) => total + compactionTokens(message), 0);
}

/**
 * Provider usage of the last reply plus CJK-aware estimates of what followed.
 * Provider usage already contains the instructions and tools; an estimate does
 * not. Usage from before the last compaction describes messages that are gone.
 */
export function compactionContextTokens(
  messages: AgentMessage[],
): { tokens: number; includesInstructions: boolean } {
  const estimate = estimateContextTokens(messages);
  const reply = estimate.lastUsageIndex === null ? undefined : messages[estimate.lastUsageIndex];
  const compactedAt = messages.findLast((message) => message.role === "compactionSummary")?.timestamp;
  if (!reply || (compactedAt !== undefined && reply.timestamp <= compactedAt)) {
    return { tokens: historyTokens(messages), includesInstructions: false };
  }
  const trailing = messages.slice(estimate.lastUsageIndex! + 1);
  return { tokens: estimate.usageTokens + historyTokens(trailing), includesInstructions: true };
}

/**
 * Keeps the latest authoritative tool results and a recent tail within budget.
 * Authoritative results get at most half of it, newest first: the model can
 * read a dropped one again, but it cannot answer an oversized request.
 * Every kept tool result keeps the assistant message that called it (and that
 * call's sibling results); like pi's findCutPoint, the tail never starts at a
 * tool result. OpenAI-compatible APIs reject a tool message without its call.
 */
export function retainAuthoritativeTail(messages: AgentMessage[], budget: number): AgentMessage[] {
  const kept = new Set<number>();
  const owners = toolCallOwners(messages);
  let used = 0;
  for (const index of [...authoritativeResultIndexes(messages)].sort((left, right) => right - left)) {
    const message = messages[index];
    const owner = message?.role === "toolResult" ? owners.get(message.toolCallId) : undefined;
    if (owner === undefined) continue;
    const block = toolBlock(messages, owner).filter((item) => !kept.has(item));
    const size = historyTokens(block.map((item) => messages[item]!));
    if (used + size > budget / 2) continue;
    used += size;
    for (const item of block) kept.add(item);
  }
  let start = messages.length;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index]!;
    if (!kept.has(index)) used += compactionTokens(message);
    if (used > budget) break;
    if (message.role !== "toolResult") start = index;
  }
  for (let index = start; index < messages.length; index += 1) kept.add(index);
  const ordered = [...kept].sort((left, right) => left - right).map((index) => messages[index]!);
  const calls = new Set(ordered.flatMap((message) => message.role === "assistant"
    ? message.content.flatMap((part) => part.type === "toolCall" ? [part.id] : []) : []));
  return ordered.filter((message) => message.role !== "toolResult" || calls.has(message.toolCallId));
}

function toolCallOwners(messages: AgentMessage[]): Map<string, number> {
  const owners = new Map<string, number>();
  messages.forEach((message, index) => {
    if (message.role !== "assistant") return;
    for (const part of message.content) if (part.type === "toolCall") owners.set(part.id, index);
  });
  return owners;
}

/** The assistant message at `owner` and every result of its tool calls. */
function toolBlock(messages: AgentMessage[], owner: number): number[] {
  const assistant = messages[owner];
  if (assistant?.role !== "assistant") return [];
  const ids = new Set(assistant.content.flatMap((part) => part.type === "toolCall" ? [part.id] : []));
  const block = [owner];
  for (let index = owner + 1; index < messages.length; index += 1) {
    const message = messages[index]!;
    if (message.role === "assistant") break;
    if (message.role === "toolResult" && ids.has(message.toolCallId)) block.push(index);
  }
  return block;
}

function authoritativeResultIndexes(messages: AgentMessage[]): Set<number> {
  const sourceTools = new Set(["create_resume_workspace"]);
  const workspaceTools = new Set([
    "create_resume_workspace", "get_resume_workspace", "apply_resume_content",
    "add_resume_material", "confirm_no_resume_material", "pause_resume_for_material",
    "decline_resume_material",
  ]);
  let source = -1;
  let workspace = -1;
  let profile = -1;
  let preference = -1;
  let error = -1;
  messages.forEach((message, index) => {
    if (message.role !== "toolResult") return;
    if (sourceTools.has(message.toolName)) source = index;
    if (workspaceTools.has(message.toolName)) workspace = index;
    if (message.toolName === "get_user_profile" || message.toolName === "prepare_profile_update") profile = index;
    if (message.toolName === "get_preferences" || message.toolName === "resolve_preferences" || message.toolName === "prepare_preference_change") preference = index;
    if (message.isError) error = index;
  });
  return new Set([source, workspace, profile, preference, error].filter((index) => index >= 0));
}
