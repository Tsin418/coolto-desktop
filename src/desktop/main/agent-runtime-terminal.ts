import type { ConversationRunTerminal } from "../shared/types.js";
import type { ConversationAgentContext } from "./agent-runtime-context.js";
import { createRunTerminal } from "./agent-run-terminal.js";
import { contactFieldNames } from "../../resume/generation-prerequisites.js";
import { missingContactOfRun } from "../../tools/agent-orchestrated/missing-prerequisites-result.js";
import { usableBelowStandard } from "../../resume/workspace/below-standard-delivery.js";
import { terminalContinuationFor } from "../../resume/workspace/runtime-acceptance-contract.js";
import { resolveResumeTerminalState } from "../../resume/workspace/terminal-state.js";

export function createRunTerminalForContext(
  context: ConversationAgentContext,
  cancelled: boolean,
  error?: unknown,
): ConversationRunTerminal {
  const awaitingApproval = context.agent.getPendingApprovals().length > 0;
  return { ...outcome(context, cancelled, error), ...(awaitingApproval ? { awaitingApproval } : {}) };
}

function outcome(context: ConversationAgentContext, cancelled: boolean, error?: unknown): ConversationRunTerminal {
  const missingContact = cancelled || error !== undefined ? undefined
    : missingContactOfRun(context.agent.getMessages());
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
