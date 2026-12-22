import { canonicalHash } from "./canonical-hash.js";
import type { AgentHarnessStateRepository } from "./agent-harness-state-repository.js";
import type { JsonValue } from "./json-types.js";
import type {
  AgentCheckpointV1,
  AgentRunV1,
  AgentTaskStatus,
  AgentTaskV1,
} from "./task-types.js";
import { uuidV7 } from "./uuid-v7.js";
import { createDelegationGrant } from "./delegation-grant.js";
import { isAgentHarnessStateUnreadable } from "./agent-harness-state-unreadable.js";
import { openTaskRun, TERMINAL_TASK_STATUSES as TERMINAL } from "./agent-task-run-start.js";
import type { StartRunInput } from "./agent-task-run-start.js";
import { removeTaskRecords } from "./agent-task-removal.js";
import type { DelegationGrantDraft } from "./delegation-grant.js";
import type { DelegationGrantV1 } from "./grant-types.js";

type HostStatus = Extract<AgentTaskStatus, "paused" | "canceled" | "expired" | "failed">;

export class AgentTaskStore {
  public constructor(
    private readonly ownerId: string,
    private readonly repository: AgentHarnessStateRepository,
  ) {}

  public create(conversationId: string, goal: string): Promise<AgentTaskV1> {
    const normalizedGoal = goal.trim();
    if (!conversationId.trim() || !normalizedGoal) {
      return Promise.reject(new Error("AgentTask 必须引用 Conversation 并包含目标"));
    }
    return this.repository.update((state) => {
      const task = buildTask(this.ownerId, conversationId, normalizedGoal);
      state.tasks.push(task);
      return task;
    });
  }

  public provision(input: {
    conversationId: string;
    goal: string;
    grant: Omit<
      DelegationGrantDraft,
      "ownerId" | "taskId" | "taskGoalHash" | "confirmedByUserAt"
    >;
    confirmedByUserAt: string;
  }): Promise<{ task: AgentTaskV1; grant: DelegationGrantV1 }> {
    return this.repository.update((state) => {
      const task = buildTask(this.ownerId, input.conversationId, input.goal.trim());
      const grant = createDelegationGrant({
        ...structuredClone(input.grant), ownerId: this.ownerId,
        taskId: task.id, taskGoalHash: task.goalHash,
        confirmedByUserAt: input.confirmedByUserAt,
      });
      task.grantId = grant.id;
      task.status = "queued";
      task.updatedAt = input.confirmedByUserAt;
      state.tasks.push(task);
      state.grants.push(grant);
      return { task, grant };
    });
  }

  public list(): Promise<AgentTaskV1[]> {
    return this.repository.read((state) =>
      [...state.tasks].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    );
  }

  public get(taskId: string): Promise<AgentTaskV1> {
    return this.repository.read((state) => requireTask(state.tasks, taskId, this.ownerId));
  }

  /** Null once the user deleted the task; get() is for callers that need it to exist. */
  public find(taskId: string): Promise<AgentTaskV1 | null> {
    return this.repository.read((state) => state.tasks.find((task) =>
      task.id === taskId && task.ownerId === this.ownerId) ?? null);
  }

  public remove(taskId: string): Promise<void> {
    return this.repository.update((state) => {
      requireTask(state.tasks, taskId, this.ownerId);
      removeTaskRecords(state, taskId);
    });
  }

  /** The last finished run's own words; host codes such as `host_failed` are not for people. */
  public lastReport(taskId: string): Promise<string | null> {
    return this.repository.read((state) => {
      const reason = state.runs.findLast((run) => run.taskId === taskId && run.endedAt)?.stopReason;
      return reason && !/^(?:host_\w+|app_restart|grant_revoked|runtime_busy|approval_card_lost)$/u.test(reason)
        ? reason : null;
    });
  }

  public findRunningByConversation(
    conversationId: string,
  ): Promise<AgentTaskV1 | null> {
    return this.repository.read((state) => state.tasks.find((task) =>
      task.ownerId === this.ownerId && task.conversationId === conversationId &&
      task.status === "running" && task.activeRunId !== null,
    ) ?? null).catch((error: unknown) => {
      // An unreadable state was never loaded, so no run can have started from it; chat
      // asks this before every prompt and tool call and must keep working meanwhile.
      if (isAgentHarnessStateUnreadable(error)) return null;
      throw error;
    });
  }

  public getActiveRun(taskId: string): Promise<AgentRunV1> {
    return this.repository.read((state) => {
      const task = requireTask(state.tasks, taskId, this.ownerId);
      const run = state.runs.find((candidate) => candidate.id === task.activeRunId);
      if (!run || run.status !== "running") throw new Error("AgentRun 不存在或已结束");
      return run;
    });
  }

  public startRun(input: StartRunInput): Promise<AgentRunV1> {
    return this.repository.update((state) => openTaskRun(
      state, requireTask(state.tasks, input.taskId, this.ownerId), this.ownerId, input,
    ));
  }

  public recordCheckpoint(
    checkpoint: AgentCheckpointV1,
  ): Promise<AgentCheckpointV1> {
    return this.repository.update((state) => {
      const task = requireTask(state.tasks, checkpoint.taskId, this.ownerId);
      if (checkpoint.ownerId !== this.ownerId || checkpoint.runId !== task.activeRunId ||
          checkpoint.conversationId !== task.conversationId) {
        throw new Error("AgentCheckpoint 与当前 task/run/conversation 不匹配");
      }
      state.checkpoints.push(structuredClone(checkpoint));
      task.latestCheckpointId = checkpoint.id;
      task.updatedAt = checkpoint.createdAt;
      return checkpoint;
    });
  }

  public latestCheckpoint(taskId: string): Promise<AgentCheckpointV1 | null> {
    return this.repository.read((state) => {
      const own = state.checkpoints
        .filter((candidate) => candidate.taskId === taskId && candidate.ownerId === this.ownerId);
      // Not by time: two can share a millisecond, and the clock can be set back.
      const latestId = state.tasks.find((task) => task.id === taskId)?.latestCheckpointId;
      return own.find((candidate) => candidate.id === latestId) ?? own.at(-1) ?? null;
    });
  }

  public finishRun(input: {
    taskId: string;
    runId: string;
    taskStatus: "waiting" | "completed" | "partially_completed";
    waiting?: AgentTaskV1["waiting"];
    stopReason: string;
  }): Promise<AgentTaskV1> {
    return this.repository.update((state) => {
      const task = requireTask(state.tasks, input.taskId, this.ownerId);
      const run = state.runs.find((candidate) => candidate.id === input.runId);
      if (!run || task.activeRunId !== run.id || run.status !== "running") {
        throw new Error("AgentRun 不存在或已结束");
      }
      const now = new Date().toISOString();
      run.status = input.taskStatus === "waiting" ? "waiting" : "completed";
      run.endedAt = now;
      run.stopReason = input.stopReason;
      task.status = input.taskStatus;
      task.waiting = input.taskStatus === "waiting" ? input.waiting ?? null : null;
      task.activeRunId = null;
      task.updatedAt = now;
      task.terminalAt = input.taskStatus === "waiting" ? null : now;
      return task;
    });
  }

  /** `report` tells the user why a run ended early, e.g. the model service's error. */
  public setHostStatus(taskId: string, status: HostStatus, report?: string): Promise<AgentTaskV1> {
    return this.repository.update((state) => {
      const task = requireTask(state.tasks, taskId, this.ownerId);
      // A finished task stays finished: cancel or a repeat is a no-op, anything else is stale.
      const finished = TERMINAL.has(task.status);
      if (finished && (status === task.status || status === "canceled")) return task;
      if (finished) throw new Error("终态 AgentTask 不能重新运行");
      const now = new Date().toISOString();
      const run = state.runs.find((candidate) => candidate.id === task.activeRunId);
      if (run?.status === "running") {
        run.status = status === "failed" ? "failed" : "canceled";
        run.endedAt = now;
        run.stopReason = report?.trim().slice(0, 300) || `host_${status}`;
      }
      task.status = status;
      task.activeRunId = null;
      task.waiting = null;
      task.updatedAt = now;
      task.terminalAt = status === "paused" ? null : now;
      return task;
    });
  }

  public recoverInterruptedRuns(): Promise<AgentTaskV1[]> {
    return this.repository.update((state) => {
      const recovered: AgentTaskV1[] = [];
      const now = new Date().toISOString();
      for (const task of state.tasks) {
        if (task.ownerId !== this.ownerId || task.status !== "running") continue;
        const run = state.runs.find((candidate) => candidate.id === task.activeRunId);
        if (run?.status === "running") {
          run.status = "canceled";
          run.endedAt = now;
          run.stopReason = "app_restart";
        }
        task.status = "paused";
        task.activeRunId = null;
        task.waiting = null;
        task.updatedAt = now;
        recovered.push(task);
      }
      return recovered;
    });
  }
}

export function requireTask(
  tasks: AgentTaskV1[],
  taskId: string,
  ownerId: string,
): AgentTaskV1 {
  const task = tasks.find((candidate) => candidate.id === taskId);
  if (!task || task.ownerId !== ownerId) throw new Error("AgentTask 不存在或不属于当前用户");
  return task;
}

function buildTask(
  ownerId: string,
  conversationId: string,
  goal: string,
): AgentTaskV1 {
  if (!conversationId.trim() || !goal) {
    throw new Error("AgentTask 必须引用 Conversation 并包含目标");
  }
  const now = new Date().toISOString();
  return {
    version: 1, id: uuidV7(), ownerId, conversationId,
    capabilityProfile: "browser_enhance", goal,
    goalHash: canonicalHash(goal as JsonValue), grantId: null,
    status: "awaiting_consent", waiting: null, activeRunId: null,
    latestCheckpointId: null, createdAt: now, updatedAt: now, terminalAt: null,
  };
}
