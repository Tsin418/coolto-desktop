import type { ActionExecutor } from "../../../approvals/executor-registry.js";
import type { AgentTaskProposalService } from "./agent-task-proposal-service.js";
import { recordManagedTaskStatus } from "../../../diagnostics/record-product-action.js";

export function createAgentTaskApprovalExecutor(
  proposals: AgentTaskProposalService,
): ActionExecutor {
  return {
    execute: async ({ payload }) => {
      const proposalId = readProposalId(payload);
      const taskId = await proposals.execute(proposalId);
      recordManagedTaskStatus("queued", { taskId });
      const ownChat = proposals.hasOwnChat(proposalId);
      return {
        summary: ownChat ? "这个任务在单独的对话里运行，过程和结果可以在左侧的对话历史中打开。"
          : "Agent 任务授权已确认，等待启动。",
        details: { proposalId, taskId, ...(ownChat ? { ownChat } : {}) },
      };
    },
  };
}

function readProposalId(payload: unknown): string {
  if (!payload || typeof payload !== "object" ||
      typeof (payload as { proposalId?: unknown }).proposalId !== "string") {
    throw new Error("AgentTask approval payload 无效");
  }
  return (payload as { proposalId: string }).proposalId;
}
