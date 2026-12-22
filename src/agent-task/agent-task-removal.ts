import type { AgentHarnessStateV1 } from "./agent-harness-state.js";

const TASK_RECORDS = [
  "runs", "checkpoints", "grants", "policyDecisions", "stageTransitions", "events",
  "browserLeads", "leadEvaluations", "jobSourceCursors", "inboxCursors", "externalSignals",
  "aiNativeArtifacts",
] as const;

/**
 * Removes a task and everything recorded for it. Submissions stay, with the action
 * receipts they refer to: they stop a second application for the same job and are the
 * evidence behind a tracker record.
 */
export function removeTaskRecords(state: AgentHarnessStateV1, taskId: string): void {
  const removedGrants = new Set(
    state.grants.filter((grant) => grant.taskId === taskId).map((grant) => grant.id),
  );
  const keptTokens = new Set(state.submissionIntents.map((intent) => intent.actionTokenId));
  const keptReceipts = new Set(state.submissionReceipts.map((receipt) => receipt.actionReceiptId));
  state.tasks = state.tasks.filter((task) => task.id !== taskId);
  for (const field of TASK_RECORDS) {
    const records = state[field] as Array<{ taskId: string }>;
    (state as unknown as Record<string, unknown>)[field] =
      records.filter((record) => record.taskId !== taskId);
  }
  state.revocations = state.revocations.filter((value) => !removedGrants.has(value.grantId));
  state.actionTokens = state.actionTokens
    .filter((token) => token.taskId !== taskId || keptTokens.has(token.id));
  state.actionReceipts = state.actionReceipts
    .filter((receipt) => receipt.taskId !== taskId || keptReceipts.has(receipt.id));
}
