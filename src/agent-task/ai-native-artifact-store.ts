import type { AgentHarnessStateRepository } from "./agent-harness-state-repository.js";
import { requireTask } from "./agent-task-store.js";
import type { AiNativeArtifactV1 } from "./ai-native-artifact-types.js";

/** Drafts, briefs and notices that tasks of older versions wrote. Nothing adds to them any more. */
export class AiNativeArtifactStore {
  public constructor(
    private readonly ownerId: string,
    private readonly repository: AgentHarnessStateRepository,
  ) {}

  public list(taskId: string): Promise<AiNativeArtifactV1[]> {
    return this.repository.read((state) => {
      requireTask(state.tasks, taskId, this.ownerId);
      return state.aiNativeArtifacts.filter((item) => item.taskId === taskId)
        .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    });
  }
}
