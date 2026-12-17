import type { UserServices } from "./user-services-contract.js";

type AgentWork = Pick<
  UserServices, "agentTaskScheduler" | "agentTasks" | "reminderScheduler" | "agent"
>;

/**
 * Stops the account's autonomous work for logout, account switch or window close.
 * Waiting for a scheduler-started run first would hang teardown for minutes and let its
 * policy hooks act after the grants were revoked, so: no new wakes, cancel the live run
 * (parked as paused, not failed), then let the canceled tick settle.
 */
export async function quiesceUserAgentWork(current: AgentWork): Promise<void> {
  current.agentTaskScheduler.dispose();
  current.agentTasks.interrupt();
  await current.reminderScheduler.quiesce();
  await current.agent.quiesce();
  await current.agentTaskScheduler.quiesce();
}
