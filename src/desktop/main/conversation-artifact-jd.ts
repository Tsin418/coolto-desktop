import type { JdArtifactData } from "../shared/types.js";
import type { ConversationAgentContext } from "./agent-runtime-context.js";

/** The card of the job the agent just prepared, while its save approval waits for the user. */
export function pendingJdArtifact(context: ConversationAgentContext): JdArtifactData | undefined {
  const proposal = context.jdProposalStore.getActive();
  const approval = proposal && context.agent.getPendingApprovals()
    .find((item) => item.actionType === "jd.save");
  if (!approval) return undefined;
  return {
    proposalId: proposal.id,
    approvalRequestId: approval.id,
    title: proposal.title,
    company: proposal.company,
    targetRole: proposal.targetRole,
    sourceKind: proposal.sourceKind,
    sourceUrl: proposal.sourceUrl,
    requirements: proposal.requirements.map(({ text, category, importance }) => ({ text, category, importance })),
    status: "pending",
    createdAt: approval.createdAt,
  };
}
