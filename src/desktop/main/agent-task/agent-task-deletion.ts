import type { AgentHarnessServices } from "../../../agent-task/agent-harness-services.js";
import type { AgentTaskRunner } from "../../../agent-task/agent-task-runner.js";

/** The user removes a task, whatever its state: a live one is stopped first. */
export async function deleteAgentTask(
  services: AgentHarnessServices,
  runner: AgentTaskRunner,
  taskId: string,
): Promise<void> {
  const task = await services.tasks.get(taskId);
  if (!task.terminalAt) await runner.cancel(taskId);
  await services.tasks.remove(taskId);
  await services.evidence?.clearTask?.(taskId).catch(() => undefined);
}
