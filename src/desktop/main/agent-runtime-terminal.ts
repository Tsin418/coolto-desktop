import type { AgentMessage } from "@earendil-works/pi-agent-core";

import { isWrappedInternalPrompt } from "../../agent/internal-prompt.js";
import type { ConversationRunTerminal } from "../shared/types.js";
import type { ConversationAgentContext } from "./agent-runtime-context.js";
import { createRunTerminal } from "./agent-run-terminal.js";
import { UNFINISHED_RUN_TEXTS } from "./conversation-unfinished-run.js";
import { contactFieldNames } from "../../resume/generation-prerequisites.js";
import { missingContactOfRun } from "../../tools/agent-orchestrated/missing-prerequisites-result.js";
import { usableBelowStandard } from "../../resume/workspace/below-standard-delivery.js";
import { terminalContinuationFor } from "../../resume/workspace/runtime-acceptance-contract.js";
import { resolveResumeTerminalState } from "../../resume/workspace/terminal-state.js";

const REGENERATE_HINT = "点“用最新资料重新生成”，助手会按现在的资料重写。不想重写，也可以在预览里手动修改。";

export const EMPTY_REPLY_TEXT = "模型这次没有返回回答。可以重试，或在「设置 → AI 接口」里换一个模型。";

/** Small models sometimes end with an empty message; without this the chat just goes quiet. */
export function withEmptyReply(
  terminal: ConversationRunTerminal,
  messages: readonly AgentMessage[],
): ConversationRunTerminal {
  if (terminal.status !== "completed" || terminal.awaitingApproval) return terminal;
  const asked = messages.findLastIndex((message) => message.role === "user");
  const last = messages.at(-1);
  if (asked < 0 || last?.role !== "assistant" || last.content.some((part) => part.type === "toolCall") ||
      isWrappedInternalPrompt(textOf(messages[asked]!)) ||
      messages.slice(asked + 1).some((message) => message.role === "assistant" && textOf(message).trim())) {
    return terminal;
  }
  return { ...terminal, status: "failed", message: EMPTY_REPLY_TEXT, canContinue: true };
}

function textOf(message: AgentMessage): string {
  if (!("content" in message)) return "";
  return typeof message.content === "string" ? message.content
    : message.content.map((part) => part.type === "text" ? part.text : "").join("");
}

export function createRunTerminalForContext(
  context: ConversationAgentContext,
  cancelled: boolean,
  error?: unknown,
): ConversationRunTerminal {
  const awaitingApproval = context.agent.getPendingApprovals().length > 0;
  return { ...outcome(context, cancelled, error), ...(awaitingApproval ? { awaitingApproval } : {}) };
}

/** The app closes under a running answer; a run that goes on after all replaces this. */
export function createInterruptedTerminal(context: ConversationAgentContext): ConversationRunTerminal {
  return { ...createRunTerminalForContext(context, false, new Error()),
    status: "failed", message: UNFINISHED_RUN_TEXTS.interrupted, canContinue: true };
}

function outcome(context: ConversationAgentContext, cancelled: boolean, error?: unknown): ConversationRunTerminal {
  const blocked = cancelled || error !== undefined ? undefined : context.blockedDraft;
  if (blocked?.changes) {
    return {
      ...createRunTerminal({ cancelled }),
      status: "needs_user_decision",
      message: `这份简历写好以后，它用到的资料有变化：${blocked.changes.join("")}${REGENERATE_HINT}`,
      canContinue: false,
      artifactId: blocked.artifactId,
      regenerate: { language: blocked.language ?? "zh-CN", ...(blocked.jd ? { jd: blocked.jd } : {}) },
    };
  }
  const missingContact = cancelled || error !== undefined ? undefined
    : blocked?.missingContact ?? missingContactOfRun(context.agent.getMessages());
  if (missingContact) {
    return {
      ...createRunTerminal({ cancelled }),
      status: "needs_user_decision",
      message: `生成简历还缺少个人信息：${contactFieldNames(missingContact)}。填好后点“继续完成”。`,
      canContinue: true,
      missingContact,
    };
  }
  const workspace = context.workspaceStore.latest();
  const artifactId = context.activeEdit?.artifactId ?? (workspace
    ? context.artifactIdByCandidate.get(workspace.candidateId)
    : undefined);
  const terminal = createRunTerminal({
    cancelled,
    ...(workspace ? { workspaceStatus: workspace.status } : {}),
    ...(artifactId ? { artifactId } : {}),
    ...(error === undefined ? {} : { error }),
  });
  if (workspace && !cancelled && error === undefined) {
    const state = resolveResumeTerminalState(workspace);
    if (state.kind === "stopped") {
      return {
        ...terminal,
        status: "stopped" as const,
        message: terminalContinuationFor("stopped", usableBelowStandard(workspace)).text,
        canContinue: false,
      };
    }
    if (state.kind === "ready_for_approval" || state.kind === "needs_user_decision") {
      return {
        ...terminal,
        status: state.kind,
        message: terminalContinuationFor(state.kind, usableBelowStandard(workspace)).text,
        canContinue: false,
      };
    }
  }
  return terminal;
}
