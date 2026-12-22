import type { AgentHarnessServices } from "./agent-harness-services.js";

/** Leaves the start of the app to the user before the task runs again. */
const WAKE_DELAY_MS = 30_000;

/**
 * An approval card lives as long as the app: after a restart the task that waited for one would
 * wait for good. It goes back to a timer, with an event that tells the Agent to show the card
 * again; nothing counts as accepted or rejected.
 */
export async function reviveLostApprovals(services: AgentHarnessServices): Promise<void> {
  for (const task of await services.tasks.list()) {
    if (task.status !== "waiting" || task.waiting?.reason !== "approval") continue;
    const { grant, revocation } = await services.grants.getActive(task.id);
    const now = Date.now();
    if (!grant || revocation || Date.parse(grant.expiresAt) <= now) continue;
    const decided = (await services.events.pending(task.id)).some((event) =>
      event.source === "approval" || task.waiting!.eventTypes.includes(event.type));
    if (decided) continue;
    const run = await services.tasks.startRun({
      taskId: task.id, wakeCause: "environment_event", expectStatuses: ["waiting"],
    });
    await services.tasks.finishRun({
      taskId: task.id, runId: run.id, taskStatus: "waiting", stopReason: "approval_card_lost",
      waiting: { reason: "timer", wakeAfter: new Date(now + WAKE_DELAY_MS).toISOString(), eventTypes: [] },
    });
    await services.events.enqueue({
      taskId: task.id, source: "system", type: "system.approval_card_lost",
      trust: "trusted_system", occurredAt: new Date(now).toISOString(),
      dedupeKey: `system.approval_card_lost:${run.id}`, payloadRef: null, payloadHash: task.goalHash,
    });
  }
}
