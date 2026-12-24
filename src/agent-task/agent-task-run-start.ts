import type { AgentHarnessStateV1 } from "./agent-harness-state.js";
import { isRetiredLoop } from "./retired-loops.js";
import type { AgentRunV1, AgentTaskStatus, AgentTaskV1 } from "./task-types.js";
import { uuidV7 } from "./uuid-v7.js";

export const TERMINAL_TASK_STATUSES: ReadonlySet<AgentTaskStatus> = new Set([
  "completed", "partially_completed", "failed", "canceled", "expired",
]);

export interface StartRunInput {
  taskId: string;
  wakeCause: AgentRunV1["wakeCause"];
  /** Wake events this run handles; they are marked delivered only once the run exists. */
  wakeEventIds?: string[];
  /**
   * The statuses the caller saw and acts on (start: queued; resume: waiting/paused;
   * scheduler wake: waiting). Checked in the same atomic update that opens the run, so a
   * racing start, pause or cancel cannot be overridden. `running` is always refused.
   */
  expectStatuses?: readonly AgentTaskStatus[];
}

/** Opens a run inside a repository update; every refusal leaves the state untouched. */
export function openTaskRun(
  state: AgentHarnessStateV1,
  task: AgentTaskV1,
  ownerId: string,
  input: StartRunInput,
): AgentRunV1 {
  if (!task.grantId) throw new Error("任务还没有得到你的同意，不能开始");
  const grant = state.grants.find((candidate) => candidate.id === task.grantId);
  const expiresAt = grant ? Date.parse(grant.expiresAt) : Number.NaN;
  if (!grant || state.revocations.some((value) => value.grantId === grant.id) ||
      !Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
    throw new Error("任务已到期或已停止，请重新开始");
  }
  if (isRetiredLoop(grant)) throw new Error("这类任务已停用，不会再运行；以前的结果还能查看和删除。");
  if (task.status === "running") throw new Error("任务已在运行中");
  if (state.tasks.some((candidate) =>
    candidate.id !== task.id && candidate.status === "running")) {
    throw new Error("另一个任务正在运行，请等它停下来再开始");
  }
  if (TERMINAL_TASK_STATUSES.has(task.status)) throw new Error("任务已经结束，不能继续运行");
  if (input.expectStatuses && !input.expectStatuses.includes(task.status)) {
    throw new Error("任务的状态刚刚变了，请看一下再试");
  }
  const wakeEventIds = [...new Set(input.wakeEventIds ?? [])];
  const run: AgentRunV1 = {
    version: 1, id: uuidV7(), taskId: task.id, ownerId,
    // Older runs are trimmed, so counting them would hand out a number twice.
    sequence: state.runs.reduce((last, candidate) =>
      candidate.taskId === task.id ? Math.max(last, candidate.sequence) : last, 0) + 1,
    wakeCause: input.wakeCause, wakeEventIds, status: "running",
    modelCalls: 0, toolCalls: 0, startedAt: new Date().toISOString(),
    endedAt: null, stopReason: null, currentStage: "observe",
    stageTransitionId: null,
  };
  for (const event of state.events) {
    if (!wakeEventIds.includes(event.id) || event.ownerId !== ownerId ||
        event.taskId !== task.id) continue;
    if (event.status === "acknowledged" || event.status === "dead_letter") continue;
    event.status = "delivered";
    event.deliveryAttempts += 1;
    event.deliveredAt = run.startedAt;
  }
  state.runs.push(run);
  task.status = "running";
  task.activeRunId = run.id;
  task.waiting = null;
  task.updatedAt = run.startedAt;
  return run;
}
