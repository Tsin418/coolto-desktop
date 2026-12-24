import type { AgentMessage } from "@earendil-works/pi-agent-core";

import { resumeAgentNextAction } from
  "../../resume/workspace/agent-next-action.js";
import { resumeBlockedReason } from "../../resume/workspace/blocked-reason.js";
import { resumeGenerationReadiness } from
  "../../resume/workspace/generation-readiness.js";
import type { ResumeWorkspace } from "../../resume/workspace/types.js";
import { hasResumeContact } from "../../resume/workspace/below-standard-delivery.js";
import { isDeliverable } from "../../resume/workspace/usable-delivery.js";
import { appendControlledAssistantMessage } from "./resume-run-feedback.js";
import { resumeRunFeedbackState } from "./resume-run-feedback-state.js";
import { usableResumeText } from "./resume-usable-feedback.js";
import {
  awaitingMaterialApproval,
  crossedResumeMaterialBoundary,
} from "./resume-material-boundary.js";

const DECLINED_RESPONSE =
  "已停止追问并保留当前草稿。由于现有事实不足，这份简历还不能使用。";
const MATERIAL_APPROVAL_RESPONSE =
  "有补充内容没有在你本轮消息中逐字出现，已放进确认卡。你确认后才会写入经历并用于简历；拒绝则不会使用。";
const STALLED_RESPONSE =
  "自动写作已停止并保留当前最好草稿。这份简历还不能使用。";

/** Says why a stopped draft cannot be used yet, and what helps. */
function stoppedExplanation(workspace: ResumeWorkspace): string {
  const blocked = resumeBlockedReason({
    blockers: resumeGenerationReadiness(workspace).blockers,
    violations: workspace.compileResult.violations,
    pendingChange: false,
    missingContact: !hasResumeContact(workspace.structure.contact),
    noMoreMaterial: Boolean(workspace.factNeutralAuthorization) ||
      workspace.materialRequest?.resolution !== "best_effort_stalled",
  });
  return blocked ? `目前${blocked.reason}，暂时不能保存或导出。${blocked.nextStep}` : "";
}

/** Replaces model process narration only when this run crossed a material boundary. */
export function canonicalizeResumeBoundaryResponse(
  messages: AgentMessage[],
  workspace: ResumeWorkspace | undefined,
  startIndex: number,
  /** The user changed the text instead of answering: the open question was asked before. */
  userChangeDone = false,
): AgentMessage[] {
  if (!workspace || userChangeDone || startIndex >= messages.length) return messages;
  const currentRun = messages.slice(startIndex);
  const toolResults = currentRun.flatMap((message) =>
    message.role === "toolResult" ? [message] : []
  );
  const toolNames = new Set(toolResults.map((message) => message.toolName));
  const action = resumeAgentNextAction(workspace);
  let response: string | undefined;
  if (awaitingMaterialApproval(toolResults)) {
    response = MATERIAL_APPROVAL_RESPONSE;
  } else if (action.mode === "request_more_material" &&
    crossedResumeMaterialBoundary(toolResults)) {
    response = action.question ?? workspace.materialRequest?.question ??
      "请补充一个尚未写入的具体事实；如果没有更多事实，也请直接说明。";
  } else if (toolNames.has("decline_resume_material") && isDeliverable(workspace)) {
    const usable = resumeRunFeedbackState(workspace)?.usable;
    if (usable) response = `已停止追问。${usableResumeText(usable, false)}`;
  } else if (action.mode === "stop_insufficient_material" &&
    toolNames.has("decline_resume_material")) {
    response = (workspace.materialRequest?.resolution === "best_effort_stalled"
      ? STALLED_RESPONSE : DECLINED_RESPONSE) + stoppedExplanation(workspace);
  }
  if (!response) return messages;
  const assistantIndex = messages.findLastIndex((message, index) =>
    index >= startIndex && message.role === "assistant" &&
    !message.content.some((part) => part.type === "toolCall")
  );
  if (assistantIndex < 0) {
    const timestamp = Math.max(0, ...messages.map((message) => message.timestamp)) + 1;
    return appendControlledAssistantMessage(messages, response, timestamp);
  }
  const assistant = messages[assistantIndex]!;
  if (assistant.role !== "assistant") return messages;
  const canonical = [...messages];
  canonical[assistantIndex] = {
    ...assistant,
    content: [{ type: "text", text: response }],
  };
  return canonical;
}
