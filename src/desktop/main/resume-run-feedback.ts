import type { AgentMessage } from "@earendil-works/pi-agent-core";
import type { AssistantMessage, ToolResultMessage } from "@earendil-works/pi-ai";

import { isWrappedInternalPrompt } from "../../agent/internal-prompt.js";
import { resumeGenerationReadiness } from
  "../../resume/workspace/generation-readiness.js";
import type { ResumeWorkspace } from "../../resume/workspace/types.js";
import { projectConversationMessages } from "./conversation-presentation.js";
import { belowStandardShortfalls, shortfallReasonText } from
  "../../resume/workspace/below-standard-delivery.js";
import { MISSING_PREREQUISITES } from "../../tools/agent-orchestrated/missing-prerequisites-result.js";
import { ADD_FACTS_HINT, FIT_PAGE_HINT, USE_ANYWAY_HINT, resumeGapDescription } from "./resume-gap-description.js";
import { hasNoMoreResumeMaterialIntent } from "./no-material-intent.js";
import { workspaceContentChanged } from "./resume-drafts/draft-content.js";
import { awaitingMaterialApproval } from "./resume-material-boundary.js";
import { handedOverFileUnused, handsOverFile } from "./handed-over-file.js";

const RESUME_RESULT_TOOLS = new Set([
  "create_resume_workspace",
  "assess_resume_evidence",
  "apply_resume_content",
  "add_resume_material",
  "confirm_no_resume_material",
]);

export interface ResumeRunFeedbackState {
  ready: boolean;
  targetingQuality?: "standard" | "limited";
  violationCodes: string[];
  blockerCodes: string[];
  warningCodes?: string[];
  materialQuestion?: string;
  /** Why it is below standard, when the user may still save or export it after confirming that. */
  belowStandard?: string;
  /** The draft the run started from still has the same text. */
  unchanged?: boolean;
  /** Before the run, new contact data of the profile was taken over. */
  contactUpdated?: boolean;
}

export function resumeRunFeedbackState(
  workspace: ResumeWorkspace | undefined,
  base?: ResumeWorkspace,
  contactUpdated = false,
): ResumeRunFeedbackState | undefined {
  if (!workspace) return undefined;
  const readiness = resumeGenerationReadiness(workspace);
  const shortfalls = belowStandardShortfalls(workspace);
  return {
    ready: readiness.ready,
    ...(readiness.warnings.some((warning) =>
        warning.code === "critical_skill_evidence_missing"
      ) && workspace.factNeutralAuthorization
      ? { targetingQuality: "limited" as const }
      : workspace.evidenceAssessment?.targetingQuality
        ? { targetingQuality: workspace.evidenceAssessment.targetingQuality }
        : {}),
    violationCodes: workspace.compileResult.violations.map((item) => item.code),
    blockerCodes: readiness.blockers.map((item) => item.code),
    warningCodes: readiness.warnings.map((item) => item.code),
    ...(base && !workspaceContentChanged(base, workspace) ? { unchanged: true } : {}),
    ...(contactUpdated ? { contactUpdated } : {}),
    ...(shortfalls ? { belowStandard: shortfallReasonText(shortfalls) } : {}),
    ...(workspace.materialRequest?.question
      ? { materialQuestion: workspace.materialRequest.question }
      : {}),
  };
}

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
    unchanged: input.state.unchanged === true ||
      (results.length > 0 && results.every(wroteNothing)),
    rewritten: results.some((result) => result.toolName === "apply_resume_content" && !wroteNothing(result)),
    materialApplied: results.some(materialWasApplied),
    materialFailed: results.some((result) =>
      result.toolName === "add_resume_material" && result.isError
    ),
  });
  return appendAssistant(
    withoutTextOnlyAssistants(input.messages, turnStart),
    feedback,
    input.messages,
  );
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
  /** Every write of this run failed or was refused. */
  unchanged: boolean;
  /** The text of the resume was written in this run. */
  rewritten: boolean;
  materialApplied: boolean;
  materialFailed: boolean;
}): string {
  if (input.fileIntent && !input.materialApplied && (input.materialFailed || input.unchanged || !input.rewritten)) {
    return input.materialFailed
      ? "这次没有成功把你提供的文件内容写入简历，当前草稿未修改。\n" +
          "缺口：请确认文件已成功附加，并说明文件对应的经历和需要修改的部分。"
      : "这次没有从你提供的文件中提取到可安全写入的内容，当前草稿未修改。\n" +
          "缺口：请确认文件已成功附加，并说明文件对应的经历和需要修改的部分。";
  }
  const prefix = (input.state.contactUpdated ? "简历里的联系方式已换成最新的个人信息。" : "") + (input.unchanged
    ? input.state.contactUpdated ? "其他内容没有改动。"
      : `${input.noMaterialIntent ? "收到，我不会补写不存在的经历" : "这次没有改动简历"}，草稿保持原样。`
    : input.materialApplied
      ? input.fileIntent ? "已根据你提供的文件完成修改。" : "已按你提供的内容完成修改。"
      : input.noMaterialIntent
        ? "收到，我不会补写不存在的经历。已仅基于现有内容完成修改。"
        : "本轮修改已完成。");
  if (input.state.ready) {
    if (input.state.warningCodes?.includes("critical_skill_evidence_missing")) {
      return `${prefix}当前简历已通过机械与事实门槛；警告：目标岗位的关键能力仍缺少可核验的经历支持，你已选择跳过该警告。可以预览、保存和导出。`;
    }
    return input.state.targetingQuality === "limited"
      ? `${prefix}当前简历已通过机械与事实门槛；由于使用了低相关但真实的内容完成篇幅，岗位定向证据有限。可以预览、保存和导出。`
      : `${prefix}当前简历已全部达标，可以预览、保存和导出。`;
  }
  return `${input.unchanged ? prefix : `${prefix.replace(/。$/u, "")}，但`}当前简历尚未达标。\n` +
    (input.state.belowStandard
      ? `缺口：${input.state.belowStandard}。${ADD_FACTS_HINT}${
        input.state.violationCodes.includes("page_underfilled") ? FIT_PAGE_HINT : ""}\n${USE_ANYWAY_HINT}`
      : `缺口：${resumeGapDescription(input.state)}`);
}

function latestUserIndex(messages: AgentMessage[]): number {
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
): AgentMessage[] {
  return messages.filter((message, index) =>
    index <= turnStart || message.role !== "assistant" || hasToolCall(message)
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
