import { jdSaveCard } from "../../jd/approval-draft.js";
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
  await showUndecidedJobs(context);
}

/** Offers what is still undecided, such as a job that could not be saved, unless another card waits. */
export async function showUndecidedJobs(context: JobContext): Promise<void> {
  if (context.agent.getPendingApprovals().length > 0) return;
  const jobs = context.jdProposalStore?.undecided() ?? [];
  if (jobs.length) await context.approvalManager.request(...jdSaveCard(jobs));
}
