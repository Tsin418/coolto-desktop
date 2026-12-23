import type { AgentHarnessServices } from "./agent-harness-services.js";
import type { AgentRunV1 } from "./task-types.js";

/** What the wake bridge writes when the user pressed a button of a card. */
const DECIDED_BY_USER = new Set(["approval.accepted", "approval.rejected", "approval.failed"]);

/**
 * Whether nobody is there while a run works. The user is there when they started the run, and also
 * when it goes on because they just decided on its card: a task without permission to work alone
 * would otherwise ask again after every card it was given and never get further.
 */
export async function runsUnattended(
  services: Pick<AgentHarnessServices, "events">,
  run: Pick<AgentRunV1, "taskId" | "wakeCause" | "wakeEventIds">,
): Promise<boolean> {
  if (run.wakeCause === "user") return false;
  if (run.wakeCause !== "environment_event") return true;
  for (const id of run.wakeEventIds) {
    const event = await services.events.get(run.taskId, id).catch(() => undefined);
    if (event?.source === "approval" && event.trust === "trusted_system" && DECIDED_BY_USER.has(event.type)) return false;
  }
  return true;
}
