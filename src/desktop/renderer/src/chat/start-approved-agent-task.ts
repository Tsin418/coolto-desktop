import type { ConversationDetail, DesktopApi, DesktopApprovalRequest } from "@desktop/types";

/**
 * Starts the task of the card that was just accepted. A second task of a chat got a chat of its own:
 * it runs there, so this chat does not wait for it, and `failed` hears when it could not start.
 */
export async function startApprovedAgentTask(
  api: DesktopApi,
  conversationId: string,
  card: Pick<DesktopApprovalRequest, "createdAt" | "preview">,
  failed: (error: unknown) => unknown,
): Promise<ConversationDetail> {
  const queued = (await api.agentTasks.list()).filter((item) => item.status === "queued");
  const goal = card.preview.summary?.[0]?.value;
  // The chat may still hold an older task that waits for its own first run.
  const task = queued.find((item) => item.goal === goal && item.createdAt >= card.createdAt)
    ?? queued.find((item) => item.conversationId === conversationId);
  if (task?.conversationId === conversationId) await api.agentTasks.start(task.id);
  else if (task) void api.agentTasks.start(task.id).catch(failed);
  return api.conversations.get(conversationId);
}
