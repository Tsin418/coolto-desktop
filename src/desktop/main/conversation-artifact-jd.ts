import type { JdProposal } from "../../jd/types.js";
import type { JdArtifactData } from "../shared/types.js";
import type { ConversationAgentContext } from "./agent-runtime-context.js";

/** The jobs on the card that waits for the user. */
export function pendingJdArtifacts(context: ConversationAgentContext): JdArtifactData[] {
  const approval = context.agent.getPendingApprovals().find((item) => item.actionType === "jd.save");
  return approval ? context.jdProposalStore.undecided().map((proposal) => artifact(proposal, approval)) : [];
}

function artifact(proposal: JdProposal, approval: { id: string; createdAt: string }): JdArtifactData {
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
