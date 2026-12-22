import type { AgentHarnessServices } from "./agent-harness-services.js";
import type { AgentTaskV1 } from "./task-types.js";

/** The user-confirmed, non-widenable DelegationGrant facts handed to a run's prompt. */
export async function agentTaskGrantContext(services: AgentHarnessServices, taskId: string) {
  const active = await services.grants.getActive(taskId);
  if (!active.grant || active.revocation) throw new Error("AgentTask grant 不可用");
  return {
    grantHash: active.grant.contentHash,
    allowedDomains: active.grant.allowedDomains,
    allowedActions: active.grant.allowedActions,
    jobCriteria: active.grant.jobCriteria,
    assetPolicy: active.grant.assetPolicy,
    connectorPolicy: active.grant.connectorPolicy ?? {},
    expiresAt: active.grant.expiresAt,
  };
}

/** Told to a run that starts after the user changed the Profile or the preferences. */
const REREAD_NOTICE = "Profile 或偏好自上次检查点后已变化：不要沿用之前的结论，请重新读取后再继续。";

/**
 * A resumed run must have the grant its last checkpoint had. A changed Profile or
 * Preference does not stop it: refusing left every waiting loop stuck for good after an
 * ordinary Profile edit. The run is told to read them again instead; writes are still
 * confirmed one by one, and the grant cannot widen.
 */
export async function agentTaskResumeNotice(
  services: AgentHarnessServices,
  task: AgentTaskV1,
  grantHash: string,
): Promise<string[]> {
  const checkpoint = await services.tasks.latestCheckpoint(task.id);
  if (!checkpoint) return [];
  if (checkpoint.grantHash !== grantHash) {
    throw new Error("AgentTask 授权已变化，请重新确认后再恢复");
  }
  const current = await services.profilePreferenceContext?.();
  const changed =
    current?.profileLocalVersion !== undefined && checkpoint.profileLocalVersion === undefined ||
    checkpoint.profileVersion !== undefined &&
      checkpoint.profileVersion !== (current?.profileVersion ?? null) ||
    checkpoint.profileLocalVersion !== undefined &&
      checkpoint.profileLocalVersion !== (current?.profileLocalVersion ?? null) ||
    checkpoint.preferenceResolutionHash !== undefined &&
      checkpoint.preferenceResolutionHash !== (current?.resolutionHash ?? null);
  return changed ? [REREAD_NOTICE] : [];
}
