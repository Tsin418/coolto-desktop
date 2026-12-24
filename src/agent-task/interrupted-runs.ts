import type { AgentHarnessStateV1 } from "./agent-harness-state.js";
import type { DelegationGrantV1 } from "./grant-types.js";
import { isInboxCheck } from "./retired-loops.js";
import type { AgentTaskV1 } from "./task-types.js";

/** Leaves the start of the app to the user before the check runs again. */
const WAKE_DELAY_MS = 30_000;
/** A mailbox or an AI service that is wrongly set up does not get better by itself. */
const MAX_FAILED_CHECKS = 3;
const DEFAULT_INTERVAL_MINUTES = 15;

/**
 * Parks what closing Coolto cut short. The inbox check promises to go on until the user stops it,
 * so it goes back to its timer; anything else waits until the user continues it.
 */
export function endInterruptedRuns(
  state: AgentHarnessStateV1, ownerId: string, taskId?: string,
): AgentTaskV1[] {
  const ended: AgentTaskV1[] = [];
  const now = Date.now();
  for (const task of state.tasks) {
    if (task.ownerId !== ownerId || task.status !== "running" || taskId && task.id !== taskId) continue;
    const run = state.runs.find((candidate) => candidate.id === task.activeRunId);
    if (run?.status === "running") {
      run.status = "canceled";
      run.endedAt = new Date(now).toISOString();
      run.stopReason = "app_restart";
    }
    const goesOn = inboxCheckOf(state, task) !== undefined;
    task.status = goesOn ? "waiting" : "paused";
    task.waiting = goesOn ? timer(now + WAKE_DELAY_MS) : null;
    task.activeRunId = null;
    task.updatedAt = new Date(now).toISOString();
    ended.push(task);
  }
  return ended;
}

/** When an inbox check that just failed is tried again: no network for a moment must not end it. */
export function nextInboxCheck(state: AgentHarnessStateV1, task: AgentTaskV1): AgentTaskV1["waiting"] {
  const grant = inboxCheckOf(state, task);
  const last = state.runs.filter((run) => run.taskId === task.id).slice(-MAX_FAILED_CHECKS);
  if (!grant || last.length === MAX_FAILED_CHECKS && last.every((run) => run.status === "failed")) return null;
  const minutes = Number(grant.connectorPolicy?.pollIntervalMinutes) || DEFAULT_INTERVAL_MINUTES;
  return timer(Date.now() + minutes * 60_000);
}

function inboxCheckOf(state: AgentHarnessStateV1, task: AgentTaskV1): DelegationGrantV1 | undefined {
  return state.grants.find((grant) => grant.id === task.grantId && isInboxCheck(grant));
}

function timer(at: number): NonNullable<AgentTaskV1["waiting"]> {
  return { reason: "timer", wakeAfter: new Date(at).toISOString(), eventTypes: [] };
}
