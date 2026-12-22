import type { AgentTool } from "@earendil-works/pi-agent-core";

import { requireToolCapability } from "../tools/tool-capabilities.js";
import type { AgentHarnessServices } from "./agent-harness-services.js";
import type { PolicyDecisionV1 } from "./grant-types.js";
import type { EnvironmentEventV1 } from "./environment-event-types.js";
import {
  CAPABILITY_STAGES,
  type CapabilityStage,
  type ProfilePreferenceContextSnapshot,
} from "./stage-policy.js";

/**
 * A run starts by looking. What the user accepted while the task waited counts for the run it wakes,
 * as it would have for a run that was still going; the events are delivered once, so it opens one run.
 * Changing a page needs its own card on top (TaskPageAccess).
 */
export async function openTaskStage(services: AgentHarnessServices, input: {
  task: { id: string; ownerId: string };
  runId: string;
  grantHash: string;
  byUser: boolean;
  events?: readonly EnvironmentEventV1[];
}): Promise<void> {
  const { task, runId, grantHash } = input;
  if (input.byUser) services.pageAccess.mayAskAgain(task.id);
  services.stages.start({ ownerId: task.ownerId, taskId: task.id, runId, grantHash });
  if (input.events?.some((event) => event.source === "approval" &&
      event.trust === "trusted_system" && event.type === "approval.accepted")) {
    await advanceTaskStageAfterApproval(services, task.id, runId);
  }
}

const NEXT_STEP: Record<string, string> = {
  stage_scope_not_granted: "。先读取现状（例如 get_resume、list_job_leads 或 browser_snapshot）；" +
    "要填写或点击页面，再调用 request_write_access 请用户允许",
  site_policy_blocked: "。如果没有打开网页（例如 App 刚重启），先用 browser_new_tab 打开目标页面；" +
    "否则这个网站不允许此操作，请改由用户处理",
  page_access_required: "。先调用 request_write_access 请用户允许操作当前标签页，" +
    "再用 task_need_user(reason=approval) 等待",
  fresh_observation_required: "。先对当前标签调用 browser_snapshot，再在 30 秒内操作",
  domain_not_allowed: "。这个站点不在用户授权的范围内，请用 task_need_user 说明并交给用户",
};

export function refusedToolText(decision: PolicyDecisionV1): string {
  return decision.decision === "ask" ? `需要用户确认：${decision.reasonCode}`
    : `Harness 已阻止：${decision.reasonCode}${NEXT_STEP[decision.reasonCode] ?? ""}`;
}

export function createTaskStageAdvancer(
  services: AgentHarnessServices,
  ownerId: string,
  conversationId: string,
  authority: () => ProfilePreferenceContextSnapshot | undefined,
): (to: CapabilityStage, reason: string) => Promise<void> {
  return async (to, reason) => {
    const task = await services.tasks.findRunningByConversation(conversationId);
    if (!task?.activeRunId) return;
    const active = await services.grants.getActive(task.id);
    if (!active.grant?.stagePolicy) return;
    const current = services.stages.current(task.id, task.activeRunId);
    if (!current || current.stage === "wait" ||
        CAPABILITY_STAGES.indexOf(to) <= CAPABILITY_STAGES.indexOf(current.stage)) return;
    const context = authority();
    await services.transitionStage({
      ownerId, taskId: task.id, runId: task.activeRunId,
      grantHash: active.grant.contentHash, to, reason,
      profileVersion: context?.profileVersion ?? null,
      preferenceResolutionHash: context?.resolutionHash ?? null,
    });
  };
}

export async function advanceTaskStageAfterObservation(
  services: AgentHarnessServices,
  conversationId: string,
  toolName: string,
  isError: boolean,
): Promise<void> {
  if (isError || !OBSERVATION_TOOLS.has(toolName)) return;
  const task = await services.tasks.findRunningByConversation(conversationId);
  if (!task?.activeRunId) return;
  const active = await services.grants.getActive(task.id);
  const stage = services.stages.current(task.id, task.activeRunId);
  if (!active.grant?.stagePolicy || stage?.stage !== "observe") return;
  const context = await services.profilePreferenceContext?.();
  await services.transitionStage({
    ownerId: task.ownerId, taskId: task.id, runId: task.activeRunId,
    grantHash: active.grant.contentHash, to: "prepare",
    profileVersion: context?.profileVersion ?? null,
    preferenceResolutionHash: context?.resolutionHash ?? null,
    reason: "host_observation_completed",
  });
}

export async function advanceTaskStageAfterAction(
  services: AgentHarnessServices,
  conversationId: string,
  receiptRecorded: boolean,
  tool: AgentTool | undefined,
): Promise<void> {
  // A form has many fields: only an action that has to be reconciled afterwards ends the acting.
  if (!receiptRecorded || !tool ||
      requireToolCapability(tool).idempotency !== "receipt_reconcile") return;
  const task = await services.tasks.findRunningByConversation(conversationId);
  if (!task?.activeRunId) return;
  const active = await services.grants.getActive(task.id);
  const stage = services.stages.current(task.id, task.activeRunId);
  if (!active.grant?.stagePolicy || stage?.stage !== "approved_action") return;
  const context = await services.profilePreferenceContext?.();
  await services.transitionStage({
    ownerId: task.ownerId, taskId: task.id, runId: task.activeRunId,
    grantHash: active.grant.contentHash, to: "reconcile",
    profileVersion: context?.profileVersion ?? null,
    preferenceResolutionHash: context?.resolutionHash ?? null,
    reason: "host_action_receipt_recorded",
  });
}

export async function advanceTaskStageAfterApproval(
  services: AgentHarnessServices,
  taskId: string,
  runId: string,
): Promise<void> {
  const task = await services.tasks.get(taskId);
  const active = await services.grants.getActive(taskId);
  const stage = services.stages.current(taskId, runId);
  if (!active.grant?.stagePolicy || !stage || stage.stage === "wait") return;
  const context = await services.profilePreferenceContext?.();
  const transition = {
    ownerId: task.ownerId, taskId, runId,
    grantHash: active.grant.contentHash,
    profileVersion: context?.profileVersion ?? null,
    preferenceResolutionHash: context?.resolutionHash ?? null,
  };
  if (stage.stage === "observe") {
    await services.transitionStage({
      ...transition, to: "prepare", reason: "host_approval_prepare_boundary",
    });
  }
  const current = services.stages.current(taskId, runId);
  if (current?.stage === "prepare") {
    await services.transitionStage({
      ...transition, to: "approved_action", reason: "host_approval_accepted",
    });
  }
}

const OBSERVATION_TOOLS = new Set([
  "browser_snapshot", "browser_list_tabs", "browser_get_active_tab",
  "browser_query_elements", "browser_recruiting_form_observe",
  "get_current_user", "get_user_profile", "get_preferences", "resolve_preferences",
  "get_jd", "search_jds", "get_experience", "search_experiences", "get_resume",
  "list_job_leads", "fetch_inbox_events", "read_inbox_event", "list_inbox_signals",
  "search_application_candidates", "get_application_loop_context", "get_answer_vault",
  "get_application_strategy_metrics",
]);
