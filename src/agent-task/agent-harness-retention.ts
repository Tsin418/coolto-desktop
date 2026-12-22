import type { AgentHarnessStateV1 } from "./agent-harness-state.js";
import type { EnvironmentEventV1 } from "./environment-event-types.js";

const ACTION_RECEIPT_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;

/**
 * Newest entries kept per task for history nothing reads back to make a decision.
 * A 5-minute loop adds to each of these on every poll, and the whole state is
 * rewritten on every update, so time limits alone let the file grow for months.
 */
const KEEP_PER_TASK = {
  runs: 100, checkpoints: 20, settledEvents: 100, policyDecisions: 500,
  stageTransitions: 200, consumedTokens: 500, supersededEvaluations: 200,
};

/**
 * Drops history in two steps: the 90-day limit, then the per-task caps above.
 *
 * Never dropped, whatever the age or count: tasks, grants, submission intents and
 * receipts, uncertain action receipts, everything belonging to a task's current run,
 * tokens and receipts a submission refers to, unhandled events, and mail, approval
 * and user events (they stop repeat imports and record who controls the browser).
 */
export function pruneAgentHarnessState(
  state: AgentHarnessStateV1,
  now = Date.now(),
): void {
  const cutoff = now - ACTION_RECEIPT_RETENTION_MS;
  // Runs are appended in start order, so the last entry per task wins.
  const currentRuns = new Set(new Map(state.runs.map((run) => [run.taskId, run.id])).values());
  for (const task of state.tasks) if (task.activeRunId) currentRuns.add(task.activeRunId);

  pruneLedger(state, now, cutoff, currentRuns);
  state.policyDecisions = newestPerTask(
    state.policyDecisions.filter((value) => Date.parse(value.decidedAt) >= cutoff),
    KEEP_PER_TASK.policyDecisions, (value) => currentRuns.has(value.runId),
  );
  state.stageTransitions = newestPerTask(
    (state.stageTransitions ?? []).filter((value) => Date.parse(value.createdAt) >= cutoff),
    KEEP_PER_TASK.stageTransitions, (value) => currentRuns.has(value.runId),
  );
  pruneTaskHistory(state, currentRuns);
  prunePreferences(state, now, cutoff);
}

function pruneLedger(
  state: AgentHarnessStateV1, now: number, cutoff: number, currentRuns: Set<string>,
): void {
  const submissionReceiptIds = new Set(
    state.submissionReceipts.map((value) => value.actionReceiptId),
  );
  const submissionTokenIds = new Set(state.submissionIntents.map((value) => value.actionTokenId));
  for (const token of state.actionTokens) {
    if (token.receiptId && submissionTokenIds.has(token.id)) submissionReceiptIds.add(token.receiptId);
  }
  // The consent card promises 90 days of ordinary receipts, so they get no count cap.
  state.actionReceipts = state.actionReceipts.filter((receipt) =>
    Date.parse(receipt.createdAt) >= cutoff || receipt.status === "uncertain" ||
    submissionReceiptIds.has(receipt.id),
  );
  const receiptIds = new Set(state.actionReceipts.map((receipt) => receipt.id));
  // An unused token of a task's latest run is evidence that reconcileInvalidatedRun
  // still has to turn into an "uncertain" receipt (e.g. after a crash mid-submit), so
  // it outlives its expiry. Expiry still blocks it in ActionLedger.consume.
  state.actionTokens = newestPerTask(
    state.actionTokens.filter((token) => submissionTokenIds.has(token.id) || (token.receiptId
      ? receiptIds.has(token.receiptId)
      : Date.parse(token.expiresAt) >= now || currentRuns.has(token.runId))),
    KEEP_PER_TASK.consumedTokens,
    (token) => !token.receiptId || submissionTokenIds.has(token.id) || currentRuns.has(token.runId),
  );
}

function pruneTaskHistory(state: AgentHarnessStateV1, currentRuns: Set<string>): void {
  const neededRuns = new Set([
    ...currentRuns,
    ...state.submissionIntents.map((value) => value.runId),
    ...state.actionTokens.filter((token) => !token.receiptId).map((token) => token.runId),
  ]);
  state.runs = newestPerTask(state.runs, KEEP_PER_TASK.runs, (run) => neededRuns.has(run.id));
  const latestCheckpoints = new Set(state.tasks.map((task) => task.latestCheckpointId));
  state.checkpoints = newestPerTask(
    state.checkpoints, KEEP_PER_TASK.checkpoints, (value) => latestCheckpoints.has(value.id),
  );
  state.events = newestPerTask(
    state.events, KEEP_PER_TASK.settledEvents, (event) => !isSettledMachineEvent(event),
  );
  const latestEvaluations = new Set(
    new Map(state.leadEvaluations.map((value) => [value.leadId, value.id])).values(),
  );
  state.leadEvaluations = newestPerTask(
    state.leadEvaluations, KEEP_PER_TASK.supersededEvaluations,
    (value) => latestEvaluations.has(value.id),
  );
}

function prunePreferences(state: AgentHarnessStateV1, now: number, cutoff: number): void {
  state.preferenceSuppressions = state.preferenceSuppressions.filter((entry) =>
    Date.parse(entry.expiresAt) >= now,
  );
  state.preferenceSuggestions = state.preferenceSuggestions.filter((suggestion) =>
    Date.parse(suggestion.expiresAt) >= now,
  );
  state.preferenceUsage = state.preferenceUsage.filter((usage) =>
    usage.lastUsedAt === null || Date.parse(usage.lastUsedAt) >= cutoff,
  );
}

function isSettledMachineEvent(event: EnvironmentEventV1): boolean {
  return ["timer", "system", "browser"].includes(event.source) &&
    ["acknowledged", "dead_letter"].includes(event.status);
}

/** Entries are appended in time order; `required` ones stay and do not use up the limit. */
function newestPerTask<T extends { taskId: string }>(
  entries: T[], limit: number, required: (entry: T) => boolean,
): T[] {
  const kept = new Map<string, number>();
  const keep = new Set<T>();
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const entry = entries[index]!;
    if (required(entry)) { keep.add(entry); continue; }
    const count = kept.get(entry.taskId) ?? 0;
    if (count >= limit) continue;
    kept.set(entry.taskId, count + 1);
    keep.add(entry);
  }
  return keep.size === entries.length ? entries : entries.filter((entry) => keep.has(entry));
}
