import type { AgentHarnessStateRepository } from "./agent-harness-state-repository.js";
import { requireTask } from "./agent-task-store.js";

export class TaskTimer {
  public constructor(
    private readonly ownerId: string,
    private readonly repository: AgentHarnessStateRepository,
  ) {}

  /** Puts off a wake that found nothing to do, unless the task was started or changed meanwhile. */
  public postpone(taskId: string, from: string, to: string): Promise<void> {
    return this.repository.update((state) => {
      const { status, waiting } = requireTask(state.tasks, taskId, this.ownerId);
      if (status === "waiting" && waiting?.reason === "timer" && waiting.wakeAfter === from) waiting.wakeAfter = to;
    });
  }
}
