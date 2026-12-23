import type { AgentTaskView, ConversationDetail, DesktopApi } from "@desktop/types";
import { agentTaskActions } from "../agent-tasks/agent-task-actions.js";

/**
 * The task whose run was the last thing in this chat, when the user stopped it and it may run on.
 * What the user wrote after that is an ordinary message, and its buttons are about the message.
 * So are they once the task's permission was withdrawn or ran out: running it on could only fail,
 * and the task page offers no "继续" for it either.
 */
export async function pausedTaskOf(
  api: Pick<DesktopApi, "agentTasks">,
  conversation: Pick<ConversationDetail, "id" | "messages">,
): Promise<AgentTaskView | undefined> {
  const asked = conversation.messages.filter((message) => message.role === "user").at(-1)?.createdAt ?? "";
  const task = (await api.agentTasks.list()).find((candidate) =>
    candidate.conversationId === conversation.id && candidate.status === "paused" && asked < candidate.updatedAt);
  if (!task) return undefined;
  return agentTaskActions(await api.agentTasks.get(task.id), Date.now()).resume ? task : undefined;
}
