import type { BrowserAgentStatusBridge } from "../browser/browser-agent-status-bridge.js";
import type { UserServices } from "../user-services.js";

export function bindBrowserAgentCommands(
  status: BrowserAgentStatusBridge,
  services: () => Promise<UserServices>,
): void {
  status.onCommand(async (command, taskId) => {
    const current = await services();
    if (command === "stop") {
      await current.agentTasks.cancel(taskId);
      return;
    }
    if (command === "resume") {
      if (status.controlFor(taskId) === "user") {
        const task = await current.agentHarness.tasks.get(taskId);
        const occurredAt = new Date().toISOString();
        await current.agentHarness.events.enqueue({
          taskId, source: "user", type: "user.returned_control",
          trust: "trusted_system", occurredAt,
          dedupeKey: `user.returned_control:${taskId}:${occurredAt}`,
          payloadRef: null, payloadHash: task.goalHash,
        });
      }
      await resumeUntilRunning(current, taskId);
      return;
    }
    if (command === "takeover") {
      const task = await current.agentHarness.tasks.get(taskId);
      const occurredAt = new Date().toISOString();
      await current.agentHarness.events.enqueue({
        taskId, source: "user", type: "user.takeover",
        trust: "trusted_system", occurredAt,
        dedupeKey: `user.takeover:${taskId}:${occurredAt}`,
        payloadRef: null, payloadHash: task.goalHash,
      });
    }
    await current.agentTasks.pause(taskId);
  });
}

/**
 * A resumed run can take minutes. The command is over once the task runs: until then the
 * buttons are off, and the user must be able to take over again, pause or stop.
 */
async function resumeUntilRunning(
  { agentHarness, agentTasks }: Pick<UserServices, "agentHarness" | "agentTasks">,
  taskId: string,
): Promise<void> {
  let stopWatching = (): void => undefined;
  const running = new Promise<void>((resolve) => {
    stopWatching = agentHarness.subscribe(() => {
      void agentHarness.tasks.find(taskId).then((task) => {
        if (task?.status === "running") resolve();
      }).catch(() => undefined);
    });
  });
  // A run that fails later shows its reason on the task itself.
  try { await Promise.race([running, agentTasks.resume(taskId)]); } finally { stopWatching(); }
}
