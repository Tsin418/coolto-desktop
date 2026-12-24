import type { AgentTaskProposalView, AgentTaskReview } from "@desktop/types";
import { agentTaskReview } from "../../../../agent-task/task-review.js";

/** The same three parts the card in the chat shows. */
export function proposalReview(proposal: AgentTaskProposalView): AgentTaskReview {
  return agentTaskReview(proposal.input);
}
