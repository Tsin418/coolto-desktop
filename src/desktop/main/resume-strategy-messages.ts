import type { AgentMessage } from "@earendil-works/pi-agent-core";

import { STRATEGY_FALLBACK_MESSAGE } from "../../resume/strategy/tailored-fallback.js";
import { belowStandardShortfalls, shortfallReasonText, usableBelowStandard } from
  "../../resume/workspace/below-standard-delivery.js";
import type { ResumeWorkspace } from "../../resume/workspace/types.js";
import { USE_ANYWAY_HINT } from "./resume-gap-description.js";
import { appendControlledAssistantMessage } from "./resume-run-feedback.js";

/** A draft the user may still save or export after a confirmation is not reported as "nothing written". */
export function strategyFallbackMessage(workspace: ResumeWorkspace): string {
  const shortfalls = usableBelowStandard(workspace) ? belowStandardShortfalls(workspace) : undefined;
  if (!shortfalls) return STRATEGY_FALLBACK_MESSAGE;
  return "AI 试了多次，这份针对性简历仍未达标，草稿已保留。" +
    `目前未达标：${shortfallReasonText(shortfalls)}。${USE_ANYWAY_HINT}` +
    "也可以使用通用简历继续投递，或者不继续投递这个岗位。";
}

export function replaceFailedResumeRunWithStrategyMessage(
  messages: AgentMessage[],
  text: string,
): AgentMessage[] {
  const turnStart = messages.findLastIndex((message) => message.role === "user");
  if (turnStart < 0) return messages;
  const withControlled = appendControlledAssistantMessage(messages, text);
  if (withControlled.length === messages.length) {
    return messages.slice(0, turnStart + 1);
  }
  return [
    ...messages.slice(0, turnStart + 1),
    withControlled.at(-1)!,
  ];
}
