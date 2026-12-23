import type { AgentTaskView, ConversationDetail, DesktopApi } from "@desktop/types";

/**
 * The task whose run was the last thing in this chat, when the user stopped it. What the user
 * wrote after that is an ordinary message, and its buttons are about the message.
 */
export async function pausedTaskOf(
  api: Pick<DesktopApi, "agentTasks">,
  conversation: Pick<ConversationDetail, "id" | "messages">,
): Promise<AgentTaskView | undefined> {
  const asked = conversation.messages.filter((message) => message.role === "user").at(-1)?.createdAt ?? "";
  return (await api.agentTasks.list()).find((task) =>
    task.conversationId === conversation.id && task.status === "paused" && asked < task.updatedAt);
}
