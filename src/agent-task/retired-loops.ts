import type { AgentHarnessServices } from "./agent-harness-services.js";
import { TERMINAL_TASK_STATUSES } from "./agent-task-run-start.js";
import type { DelegationGrantV1 } from "./grant-types.js";

/** Scheduled tasks of older versions. Their results stay readable; nothing starts them again. */
const RETIRED_LOOPS = new Set<unknown>([
  "application_follow_up", "interview_briefing", "application_strategy", "risk_deadline_watch",
]);

type LoopGrant = Pick<DelegationGrantV1, "jobCriteria" | "connectorPolicy">;

export function loopKindOf(grant: LoopGrant): unknown {
  return grant.jobCriteria.loopKind ?? grant.connectorPolicy?.loopKind;
}

export function isRetiredLoop(grant: LoopGrant): boolean {
  return RETIRED_LOOPS.has(loopKindOf(grant));
}

export function isInboxCheck(grant: LoopGrant): boolean {
  return loopKindOf(grant) === "mail_app_schedule";
}

/** Ends what an older version left queued or waiting, before anything could wake it. */
export async function stopRetiredTasks(services: AgentHarnessServices): Promise<void> {
  const retired = await services.grants.retiredTaskIds();
  if (retired.size === 0) return;
  for (const task of await services.tasks.list()) {
    if (retired.has(task.id) && !TERMINAL_TASK_STATUSES.has(task.status)) {
      await services.tasks.setHostStatus(task.id, "canceled");
    }
  }
}
