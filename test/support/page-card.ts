import type { AgentHarnessServices } from "../../src/agent-task/agent-harness-services.js";

/** The user accepted the write-access card of this task for this tab and site. */
export function acceptPageCard(
  services: AgentHarnessServices, taskId: string, tabId: string, url: string,
): void {
  services.pageAccess.asked("page-card", taskId, { tabId, origin: new URL(url).origin });
  services.pageAccess.decided("page-card", "accepted");
}
