import type { DesktopApi } from "../../../shared/types.js";

/** Tasks are listed newest first, so a task that was started over leads to its latest run. */
export async function taskOfChat(
  api: Pick<DesktopApi, "agentTasks">, conversationId: string,
): Promise<string | null> {
  return (await api.agentTasks.list()).find((task) => task.conversationId === conversationId)?.id ?? null;
}
