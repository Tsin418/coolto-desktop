import type { Agent, AgentMessage } from "@earendil-works/pi-agent-core";
import type { StreamFn } from "@earendil-works/pi-agent-core";

import { wrapInternalPrompt } from "./internal-prompt.js";
import type { CooltoAgentOptions } from "./coolto-agent-types.js";
import type { OutputRepetitionReason } from "./output-repetition-guard.js";
import type { TurnGovernor } from "./turn-governor.js";

const BASE_RECOVERY =
  "上一条模型响应因长时间没有工具推进而被中止。不要复述已删除的分析。若下方权威状态仍给出与用户当前指令一致的安全工具动作，第一项输出必须是一次批量工具调用，禁止先输出可见计划；若没有安全动作，保留当前最好结果并结束恢复。运行保护本身不得产生新的用户问题；只有原任务无法执行、用户未拒绝追问且缺失信息无法合理判断时，才提出一个不超过100字的必要问题。";

/** No unfinished work waits for a tool call, so a long text is the answer itself and not a runaway plan. */
export function isLongAnswer(reason: OutputRepetitionReason, authority: () => string | undefined): boolean {
  return reason === "narrative_limit" && !authority();
}

/**
 * Ends the stopped answer as one that reached the length limit: the user keeps it and is told how to go on.
 * As "aborted" it would also be left out of the next request, and “继续” would have nothing to continue.
 */
export function keepAsCutOff(agent: Agent): void {
  const last = agent.state.messages.at(-1);
  if (last?.role !== "assistant" || last.stopReason !== "aborted") return;
  const { errorMessage: _aborted, ...answer } = last;
  agent.state.messages = [...agent.state.messages.slice(0, -1),
    { ...answer, stopReason: "length", content: last.content.filter((part) => part.type !== "toolCall") }];
}

/** Asks again for an answer that broke off. If nothing comes back, the first attempt is what the user has. */
export async function askAgain(agent: Agent): Promise<void> {
  const broken = agent.state.messages.at(-1);
  agent.state.messages = agent.state.messages.slice(0, -1);
  await agent.continue();
  const last = agent.state.messages.at(-1);
  if (broken?.role !== "assistant" || last?.role !== "assistant" || last.stopReason !== "error" ||
    unfinishedText(last).length > 0) return;
  agent.state.messages = [...agent.state.messages.slice(0, -1), { ...last, content: unfinishedText(broken) }];
}

/** A request that broke off because the run was stopped has not failed: nothing is to be retried. */
export function stoppedNotFailed(message: Extract<AgentMessage, { role: "assistant" }>, signal: AbortSignal): void {
  if (message.stopReason !== "error" || !signal.aborted) return;
  message.stopReason = "aborted";
  delete message.errorMessage;
}

/** The text a failed answer had reached. */
export function unfinishedText(message: Extract<AgentMessage, { role: "assistant" }>) {
  return message.content.filter((part) => part.type === "text" && part.text.trim() !== "");
}

export function recoveryRequiresToolCall(authority?: string): boolean {
  return Boolean(authority?.includes("第一项输出必须是工具调用"));
}

export function recoveryStreamOptions(
  options: Parameters<StreamFn>[2],
  requireToolCall: boolean,
): Parameters<StreamFn>[2] {
  return requireToolCall
    ? { ...options, toolChoice: "required" } as Parameters<StreamFn>[2]
    : options;
}

/** Runs one guided recovery without persisting the host-only user message. */
export async function recoverFromOutputRepetition(
  agent: Agent,
  authority?: string,
): Promise<void> {
  const insertionIndex = agent.state.messages.length;
  try {
    await agent.prompt(wrapInternalPrompt([
      BASE_RECOVERY,
      authority?.trim() || "严格复用最近工具回执中的 nextAction。",
    ].join("\n")));
  } finally {
    const messages = agent.state.messages;
    if (messages[insertionIndex]?.role === "user") {
      agent.state.messages = [
        ...messages.slice(0, insertionIndex),
        ...messages.slice(insertionIndex + 1),
      ];
    }
  }
}

export async function recoverFromTurnGovernor(
  agent: Agent,
  governor: TurnGovernor | undefined,
  recovery: CooltoAgentOptions["turnGovernorRecovery"],
  promptSequence: number,
): Promise<void> {
  const reason = governor?.stopReason;
  if (!reason || !recovery) return;
  const authority = recovery(promptSequence, reason);
  if (!authority) return;
  governor.reset();
  await recoverFromOutputRepetition(agent, authority);
}
