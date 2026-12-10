import type { AgentHarnessStateV1 } from "./agent-harness-state.js";

const ACTION_RECEIPT_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;

export function pruneAgentHarnessState(
  state: AgentHarnessStateV1,
  now = Date.now(),
): void {
  const receiptCutoff = now - ACTION_RECEIPT_RETENTION_MS;
  const retainedReceipts = state.actionReceipts.filter((receipt) =>
    Date.parse(receipt.createdAt) >= receiptCutoff,
  );
  const retainedReceiptIds = new Set(retainedReceipts.map((receipt) => receipt.id));
  state.actionReceipts = retainedReceipts;
  // An unused token of a task's latest run is evidence that reconcileInvalidatedRun
  // still has to turn into an "uncertain" receipt (e.g. after a crash mid-submit), so
  // it outlives its expiry. Expiry still blocks it in ActionLedger.consume.
  // Runs are appended in start order, so the last entry per task wins.
  const latestRunByTask = new Map(state.runs.map((run) => [run.taskId, run.id]));
  state.actionTokens = state.actionTokens.filter((token) =>
    token.receiptId
      ? retainedReceiptIds.has(token.receiptId)
      : Date.parse(token.expiresAt) >= now ||
        latestRunByTask.get(token.taskId) === token.runId,
  );
  state.policyDecisions = state.policyDecisions.filter((decision) =>
    Date.parse(decision.decidedAt) >= receiptCutoff,
  );
  state.stageTransitions = (state.stageTransitions ?? []).filter((transition) =>
    Date.parse(transition.createdAt) >= receiptCutoff,
  );
  state.preferenceSuppressions = state.preferenceSuppressions.filter((entry) =>
    Date.parse(entry.expiresAt) >= now,
  );
  state.preferenceSuggestions = state.preferenceSuggestions.filter((suggestion) =>
    Date.parse(suggestion.expiresAt) >= now,
  );
  state.preferenceUsage = state.preferenceUsage.filter((usage) =>
    usage.lastUsedAt === null || Date.parse(usage.lastUsedAt) >= receiptCutoff,
  );
}
