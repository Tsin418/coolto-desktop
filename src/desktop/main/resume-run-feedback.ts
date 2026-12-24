import type { AgentMessage } from "@earendil-works/pi-agent-core";
import type { AssistantMessage, ToolResultMessage } from "@earendil-works/pi-ai";

import { isWrappedInternalPrompt } from "../../agent/internal-prompt.js";
import { projectConversationMessages } from "./conversation-presentation.js";
import { MISSING_PREREQUISITES } from "../../tools/agent-orchestrated/missing-prerequisites-result.js";
import { resumeGapDescription } from "./resume-gap-description.js";
import { hasNoMoreResumeMaterialIntent } from "./no-material-intent.js";
import { asksForMore, asksSomethingElse } from "./own-request.js";
import type { ResumeRunFeedbackState } from "./resume-run-feedback-state.js";
import { DECIDE, invitedBefore, usableResumeText } from "./resume-usable-feedback.js";
import { awaitingMaterialApproval } from "./resume-material-boundary.js";
import { handedOverFileUnused, handsOverFile } from "./handed-over-file.js";

const RESUME_RESULT_TOOLS = new Set([
  "create_resume_workspace",
  "assess_resume_evidence",
  "apply_resume_content",
  "add_resume_material",
  "confirm_no_resume_material",
]);

export function appendResumeRunFeedback(input: {
  messages: AgentMessage[];
  userText: string;
  state: ResumeRunFeedbackState | undefined;
  /** The user stopped the run; the card below the answer says so. */
  stopped?: boolean;
}): AgentMessage[] {
  if (!input.state || input.stopped) return input.messages;
  const turnStart = latestUserIndex(input.messages);
  const turn = turnStart >= 0 ? input.messages.slice(turnStart) : [];
  if (!turn.length || hasAuthoritativeQuestion(turn)) return input.messages;
  const results = turn.filter(isResumeToolResult);
  // The boundary response already tells the user to decide on the card.
  if (awaitingMaterialApproval(results)) return input.messages;
  // The answer already names what is missing; the older draft is beside the point.
  if (objectValue(results.at(-1)?.details)?.status === MISSING_PREREQUISITES) return input.messages;
  const noMaterialIntent = hasNoMoreResumeMaterialIntent(input.userText);
  const fileIntent = !noMaterialIntent &&
    /文件|附件|材料|作品|报告|模型|PPT/iu.test(input.userText) &&
    (results.length ? handsOverFile(turn, input.userText) : handedOverFileUnused(turn, input.userText));
  if (!results.length && !fileIntent && !noMaterialIntent) return input.messages;
  const feedback = buildFeedback({
    state: input.state,
    fileIntent,
    noMaterialIntent,
    created: results.some((result) => result.toolName === "create_resume_workspace" && !wroteNothing(result)),
    unchanged: input.state.unchanged === true ||
      (results.length > 0 && results.every(wroteNothing)),
    rewritten: results.some((result) => result.toolName === "apply_resume_content" && !wroteNothing(result)),
    materialApplied: results.some(materialWasApplied),
    materialFailed: results.some((result) =>
      result.toolName === "add_resume_material" && result.isError
    ),
    invitedBefore: invitedBefore(input.messages.slice(0, turnStart)
      .flatMap((message) => message.role === "assistant" ? [messageText(message)] : [])),
  });
  // What the user asked for besides the resume was written after it, and stays.
  const askedForMore = asksForMore(input.userText) || asksSomethingElse(input.userText);
  const keepFrom = askedForMore && results.length ? input.messages.indexOf(results.at(-1)!) : undefined;
  return appendAssistant(
    withoutTextOnlyAssistants(input.messages, turnStart, keepFrom),
    feedback,
    input.messages,
  );
}

/** What the tools of this run were used for. */
export function runToolWork(messages: readonly AgentMessage[]): "resume" | "other" | "none" {
  const results = messages.slice(Math.max(0, latestUserIndex(messages))).filter(({ role }) => role === "toolResult");
  return results.some(isResumeToolResult) ? "resume" : results.length ? "other" : "none";
}

export function appendControlledAssistantMessage(
  messages: AgentMessage[],
  text: string,
  timestamp = Date.now(),
): AgentMessage[] {
  return appendAssistant(messages, text, messages, timestamp);
}

function buildFeedback(input: {
  state: ResumeRunFeedbackState;
  fileIntent: boolean;
  noMaterialIntent: boolean;
  /** The resume is new, so there is no change to report. */
  created: boolean;
  /** Every write of this run failed or was refused. */
  unchanged: boolean;
  /** The text of the resume was written in this run. */
  rewritten: boolean;
  materialApplied: boolean;
  materialFailed: boolean;
  invitedBefore: boolean;
}): string {
  if (input.fileIntent && !input.materialApplied && (input.materialFailed || input.unchanged || !input.rewritten)) {
    return input.materialFailed
      ? "这次没有成功把你提供的文件内容写入简历，当前草稿未修改。\n" +
          "缺口：请确认文件已成功附加，并说明文件对应的经历和需要修改的部分。"
      : "这次没有从你提供的文件中提取到可安全写入的内容，当前草稿未修改。\n" +
          "缺口：请确认文件已成功附加，并说明文件对应的经历和需要修改的部分。";
  }
  const { polished: polishing, pending, usable } = input.state;
  const polished = polishing && (input.unchanged
    ? "试过了，现有内容排不出更好的版面，简历保持原样。" : "版面已重新排过。");
  if (polished && pending) return polished + DECIDE + (usable?.hint ? `\n提示：${usable.hint}。` : "");
  const prefix = polished || (input.state.contactUpdated ? "简历里的联系方式已换成最新的个人信息。" : "") + (input.unchanged
    ? input.state.contactUpdated ? "其他内容没有改动。"
      : `${input.noMaterialIntent ? "收到，我不会补写不存在的经历" : "这次没有改动简历"}，草稿保持原样。`
    : input.materialApplied
      ? input.fileIntent ? "已根据你提供的文件完成修改。" : "已按你提供的内容完成修改。"
      : input.noMaterialIntent
        ? "收到，我不会补写不存在的经历。已仅基于现有内容完成修改。"
        : input.created ? "" : "本轮修改已完成。");
  if (input.state.ready) {
    if (input.state.warningCodes?.includes("critical_skill_evidence_missing")) {
      return `${prefix}当前简历已通过机械与事实门槛；警告：目标岗位的关键能力仍缺少可核验的经历支持，你已选择跳过该警告。可以预览、保存和导出。`;
    }
    return input.state.targetingQuality === "limited"
      ? `${prefix}当前简历已通过机械与事实门槛；由于使用了低相关但真实的内容完成篇幅，岗位定向证据有限。可以预览、保存和导出。`
      : `${prefix}当前简历已全部达标，可以预览、保存和导出。`;
  }
  if (usable) {
    return prefix + usableResumeText(usable, !input.noMaterialIntent && !input.invitedBefore, pending);
  }
  return `${input.unchanged || !prefix ? prefix : `${prefix.replace(/。$/u, "")}，但`}当前简历还不能使用。\n` +
    `缺口：${resumeGapDescription(input.state)}`;
}

function latestUserIndex(messages: readonly AgentMessage[]): number {
  return messages.findLastIndex((message) =>
    message.role === "user" && !isWrappedInternalPrompt(messageText(message))
  );
}

function hasAuthoritativeQuestion(messages: AgentMessage[]): boolean {
  return projectConversationMessages(messages).some((message) =>
    message.role === "assistant" &&
    /^(?:【需要补充事实】|【帮你一起回忆】|【继续补充】)/u.test(message.content)
  );
}

function withoutTextOnlyAssistants(
  messages: AgentMessage[],
  turnStart: number,
  keepFrom = Number.POSITIVE_INFINITY,
): AgentMessage[] {
  return messages.filter((message, index) =>
    index <= turnStart || index > keepFrom || message.role !== "assistant" || hasToolCall(message)
  );
}

function hasToolCall(message: AssistantMessage): boolean {
  return message.content.some((part) => part.type === "toolCall");
}

function isResumeToolResult(message: AgentMessage): message is ToolResultMessage {
  return message.role === "toolResult" &&
    RESUME_RESULT_TOOLS.has(message.toolName);
}

function wroteNothing(result: ToolResultMessage): boolean {
  const details = objectValue(result.details);
  return result.isError || Boolean(details?.writeRejectedReason) ||
    details?.status === "rejected";
}

function materialWasApplied(result: ToolResultMessage): boolean {
  if (result.toolName !== "add_resume_material" || result.isError) return false;
  const details = objectValue(result.details);
  return Array.isArray(details?.addedEvidence) && details.addedEvidence.length > 0;
}

function appendAssistant(
  messages: AgentMessage[],
  text: string,
  sourceMessages = messages,
  timestamp = Date.now(),
): AgentMessage[] {
  const base = [...sourceMessages].reverse().find(
    (message): message is AssistantMessage => message.role === "assistant",
  );
  if (!base) return messages;
  const {
    errorMessage: _errorMessage,
    rawStopReason: _rawStopReason,
    deferred: _deferred,
    ...safeBase
  } = structuredClone(base);
  const feedback: AssistantMessage = {
    ...safeBase,
    content: [{ type: "text", text }],
    stopReason: "stop",
    timestamp,
    usage: zeroUsage(base.usage),
  };
  return [...messages, feedback];
}

function zeroUsage(usage: AssistantMessage["usage"]): AssistantMessage["usage"] {
  return {
    ...usage,
    input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0,
    ...(usage.reasoning === undefined ? {} : { reasoning: 0 }),
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
  };
}

function messageText(message: AgentMessage): string {
  if (!("content" in message)) return "";
  if (typeof message.content === "string") return message.content;
  if (!Array.isArray(message.content)) return "";
  return message.content.flatMap((part) =>
    part.type === "text" ? [part.text] : []
  ).join("\n");
}

function objectValue(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : undefined;
}
