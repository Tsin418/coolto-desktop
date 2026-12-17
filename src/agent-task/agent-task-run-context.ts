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

/** A resumed run must see the grant and Profile/Preference its last checkpoint saw. */
export async function assertAgentTaskResumeContext(
  services: AgentHarnessServices,
  task: AgentTaskV1,
  grantHash: string,
): Promise<void> {
  const checkpoint = await services.tasks.latestCheckpoint(task.id);
  if (!checkpoint) return;
  if (checkpoint.grantHash !== grantHash) {
    throw new Error("AgentTask 授权已变化，请重新确认后再恢复");
  }
  const current = await services.profilePreferenceContext?.();
  if (current?.profileLocalVersion !== undefined && checkpoint.profileLocalVersion === undefined) {
    throw new Error("Profile 已变化（本机投影缺少版本），请重新读取并准备 AgentTask");
  }
  if (checkpoint.profileVersion !== undefined &&
      checkpoint.profileVersion !== (current?.profileVersion ?? null)) {
    throw new Error("Profile 已变化，请重新读取并准备 AgentTask");
  }
  if (checkpoint.profileLocalVersion !== undefined &&
      checkpoint.profileLocalVersion !== (current?.profileLocalVersion ?? null)) {
    throw new Error("Profile 已变化（本机投影），请重新读取并准备 AgentTask");
  }
  if (checkpoint.preferenceResolutionHash !== undefined &&
      checkpoint.preferenceResolutionHash !== (current?.resolutionHash ?? null)) {
    throw new Error("Preference 解析已变化，请重新读取并准备 AgentTask");
  }
}
