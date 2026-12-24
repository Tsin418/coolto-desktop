import type { AgentHarnessServices } from "../../../agent-task/agent-harness-services.js";
import type { AgentTaskV1 } from "../../../agent-task/task-types.js";
import { isRetiredLoop } from "../../../agent-task/retired-loops.js";
import { agentTaskReview } from "../../../agent-task/task-review.js";
import type {
  AgentTaskDetailView,
  AgentTaskActivityView,
  AgentTaskLeadView,
  AgentTaskView,
  AgentTaskArtifactView,
} from "../../shared/types.js";

export function toAgentTaskView(task: AgentTaskV1, retired: boolean): AgentTaskView {
  return {
    id: task.id,
    conversationId: task.conversationId,
    goal: task.goal,
    status: task.status,
    waitingReason: task.waiting?.reason ?? null,
    activeRunId: task.activeRunId,
    grantId: task.grantId,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
    terminalAt: task.terminalAt,
    retired,
  };
}

export async function listAgentTaskViews(
  services: AgentHarnessServices,
): Promise<AgentTaskView[]> {
  const [tasks, retired] = await Promise.all([
    services.tasks.list(), services.grants.retiredTaskIds(),
  ]);
  return tasks.map((task) => toAgentTaskView(task, retired.has(task.id)));
}

export async function readAgentTaskDetail(
  services: AgentHarnessServices,
  taskId: string,
): Promise<AgentTaskDetailView> {
  const [task, lastReport, active, receipts, events, decisions, leads, evaluations, artifacts] = await Promise.all([
    services.tasks.get(taskId),
    services.tasks.lastReport(taskId),
    services.grants.getActive(taskId),
    services.ledger.listReceipts(taskId),
    services.events.all(taskId),
    services.policyDecisions.list(taskId),
    services.leads.list(taskId, true),
    services.leads.latestEvaluations(taskId),
    services.aiNativeArtifacts.list(taskId),
  ]);
  return {
    task: toAgentTaskView(task, active.grant !== null && isRetiredLoop(active.grant)),
    lastReport,
    grant: active.grant
      ? {
          id: active.grant.id,
          expiresAt: active.grant.expiresAt,
          revokedAt: active.revocation?.revokedAt ?? null,
          autoStarts: typeof active.grant.connectorPolicy?.autoStartAfter === "string",
          usesBrowser: active.grant.allowedActions.some((value) => value.startsWith("browser.")),
          review: agentTaskReview({ ...active.grant, goal: task.goal }),
        }
      : null,
    activity: [
      ...events.map((event): AgentTaskActivityView => ({
        id: event.id, kind: "event", title: event.type,
        detail: "", errorCode: null,
        status: event.status, occurredAt: event.receivedAt,
      })),
      // An allowed action shows up through its receipt.
      ...decisions.filter((decision) => decision.decision !== "allow").map((decision): AgentTaskActivityView => ({
        id: `${decision.toolCallId}:${decision.decidedAt}`, kind: "policy",
        title: decision.reasonCode, detail: "", errorCode: null,
        status: decision.decision, occurredAt: decision.decidedAt,
      })),
      ...receipts.map((receipt): AgentTaskActivityView => ({
        id: receipt.id, kind: "receipt", title: receipt.toolName,
        detail: receipt.targetOrigin ?? "", errorCode: receipt.errorCode,
        status: receipt.status, occurredAt: receipt.createdAt,
      })),
    ].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)),
    leads: leads.map((lead): AgentTaskLeadView => {
      const evaluation = evaluations.find((value) => value.leadId === lead.id);
      return {
        id: lead.id, company: lead.company, role: lead.role,
        location: lead.location, targetUrl: lead.targetUrl, state: lead.state,
        score: evaluation?.score ?? null,
        shortlisted: evaluation?.shortlisted ?? false,
        rationale: evaluation?.rationale ?? null,
        dismissed: lead.dismissedAt !== undefined,
        savedJdId: lead.savedJdId ?? null,
      };
    }).sort((a, b) => Number(b.shortlisted) - Number(a.shortlisted) ||
      (b.score ?? -1) - (a.score ?? -1)),
    artifacts: artifacts.map(toArtifactView),
  };
}

function toArtifactView(
  value: import("../../../agent-task/ai-native-artifact-types.js").AiNativeArtifactV1,
): AgentTaskArtifactView {
  if (value.kind === "follow_up_draft") return {
    id: value.id, kind: value.kind, title: value.subject,
    summary: "跟进邮件草稿，由你发送", applicationId: value.applicationId,
    createdAt: value.createdAt, detail: {
      body: value.body, scheduledFor: value.scheduledFor, timezone: value.timezone,
    },
  };
  if (value.kind === "interview_brief") return {
    id: value.id, kind: value.kind, title: value.title,
    summary: `${value.sections.length} 个准备主题`, applicationId: value.applicationId,
    createdAt: value.createdAt, detail: { sections: value.sections },
  };
  if (value.kind === "strategy_proposal") return {
    id: value.id, kind: value.kind, title: value.title,
    summary: value.summary, applicationId: null, createdAt: value.createdAt,
    detail: { recommendations: value.recommendations, caveat: value.caveat },
  };
  return {
    id: value.id, kind: value.kind, title: value.title,
    summary: value.rationale, applicationId: value.applicationId,
    createdAt: value.createdAt, detail: {
      severity: value.severity, rationale: value.rationale,
      evidenceQuotes: value.evidenceQuotes, deadlineAt: value.deadlineAt,
    },
  };
}
