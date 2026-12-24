import { agentTaskReview } from "../../../agent-task/task-review.js";
import type { ApprovalDraft } from "../../../approvals/types.js";
import type { AgentTaskProposalView } from "../../shared/types.js";

export const AGENT_TASK_PROVISION_ACTION = "agent_task.provision";

/** The card in the chat; its three parts are the same as in the dialogs. */
export function createAgentTaskApprovalDraft({ input }: AgentTaskProposalView): ApprovalDraft {
  return {
    actionType: AGENT_TASK_PROVISION_ACTION,
    scopeKey: `agent-task:${input.conversationId}`,
    risk: "external",
    title: "开始这个任务吗？",
    description: "点「开始」后任务在后台运行，只在 Coolto 打开时进行。",
    preview: {
      summary: [{ label: "目标", value: input.goal }],
      agentTask: agentTaskReview(input),
    },
  };
}
