import { createJdSaveApprovalDraft, createJdSaveApprovalPayload } from "../../jd/approval-draft.js";
import type { ConversationAgentContext } from "./agent-runtime-context.js";
import type { ConversationStore } from "./conversation-store.js";

type JobContext = Pick<ConversationAgentContext, "agent" | "approvalManager" | "jdProposalStore">;

/**
 * Cards live in memory, the jobs behind them with the conversation: what the user has not
 * decided on is offered again after a restart, and not only if the model remembers it.
 */
export async function restoreUndecidedJobs(
  context: JobContext, conversationId: string, store: ConversationStore,
): Promise<void> {
  const jobs = context.jdProposalStore;
  if (!jobs) return;
  jobs.restore(await store.undecidedJobs(conversationId));
  jobs.onChange = (undecided) => {
    void store.saveUndecidedJobs(conversationId, undecided).catch(() => undefined);
  };
  await showNextJob(context);
}

/** Puts the next job on the card, unless the user has a card to decide on already. */
export async function showNextJob(context: JobContext): Promise<void> {
  if (context.agent.getPendingApprovals().length > 0) return;
  const job = context.jdProposalStore?.next();
  if (!job) return;
  await context.approvalManager.request(
    createJdSaveApprovalDraft(job, context.jdProposalStore.getWaiting().map(({ title }) => title)),
    createJdSaveApprovalPayload(job),
  );
}
