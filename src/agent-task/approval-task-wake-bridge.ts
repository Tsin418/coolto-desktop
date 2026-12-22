import type { ApprovalManager } from "../approvals/approval-manager.js";
import type { ApprovalEvent } from "../approvals/types.js";
import type { AgentHarnessServices } from "./agent-harness-services.js";
import { canonicalHash } from "./canonical-hash.js";
import { advanceTaskStageAfterApproval } from "./task-stage-runtime.js";

/** Converts completed user approval decisions into generic AgentTask wake events. */
export function bindApprovalTaskWake(
  approvals: ApprovalManager,
  conversationId: string,
  services: AgentHarnessServices,
): () => void {
  const requestTasks = new Map<string, string>();
  return approvals.subscribe(async (event) => {
    if (event.type === "approval.required") {
      const task = await services.tasks.findRunningByConversation(conversationId);
      if (task) {
        requestTasks.set(event.request.id, task.id);
        approvals.assignTask(event.request.id, task.id);
      }
      return;
    }
    const decision = wakeDecision(event);
    if (!("requestId" in event)) return;
    const taskId = requestTasks.get(event.requestId);
    if (event.type === "approval.resolved" && event.decision === "replaced") {
      // A newer card of the same task took its place; that one wakes the task.
      requestTasks.delete(event.requestId);
      services.pageAccess.decided(event.requestId, "none");
      return;
    }
    if (!decision || !taskId) return;
    requestTasks.delete(event.requestId);
    services.pageAccess.decided(event.requestId,
      decision === "accepted" || decision === "rejected" ? decision : "none");
    const task = await services.tasks.get(taskId).catch(() => null);
    if (!task || task.conversationId !== conversationId ||
        !["running", "waiting"].includes(task.status) ||
        task.status === "waiting" && task.waiting?.reason !== "approval") return;
    if (decision === "accepted" && task.activeRunId) {
      await advanceTaskStageAfterApproval(services, task.id, task.activeRunId);
    }
    await services.events.enqueue({
      taskId: task.id, source: "approval", type: `approval.${decision}`,
      trust: "trusted_system", occurredAt: new Date().toISOString(),
      dedupeKey: `approval:${event.requestId}:${decision}`,
      payloadRef: null,
      payloadHash: canonicalHash({ requestId: event.requestId, decision }),
    });
  });
}

/** Every end of a card wakes its task: one that failed or was answered in words left it waiting for good. */
function wakeDecision(event: ApprovalEvent): "accepted" | "rejected" | "failed" | "answered" | null {
  if (event.type === "approval.completed") return "accepted";
  if (event.type === "approval.failed") return "failed";
  if (event.type !== "approval.resolved" || event.decision === "accept") return null;
  return event.decision === "reject" ? "rejected" : "answered";
}
